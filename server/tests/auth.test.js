import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import session from 'express-session'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { readConfig } from '../src/config/env.js'

const root = '/api/v1/auth'
const signup = {
  name: '  Sam  ',
  email: 'Sam@Example.com',
  password: 'a long test-only passphrase',
}
const login = { email: 'sam@example.com', password: signup.password }
const changed = { currentPassword: signup.password, newPassword: 'a different test passphrase' }

// # Exercise real Express, hashing and cookies without connecting to a shared database
function fixture(options = {}) {
  const records = new Map()
  const users = {
    async create(fields) {
      if (await users.findByEmail(fields.email)) throw Object.assign(new Error(), { code: 11000 })
      const user = { ...fields, id: randomUUID(), sessionVersion: 0, createdAt: new Date() }
      records.set(user.id, user)
      return user
    },
    findByEmail: (email) => [...records.values()].find((user) => user.email === email),
    findById: (id) => records.get(id),
    updateName(id, version, name) {
      const user = records.get(id)
      if (user.sessionVersion !== version) return null
      return Object.assign(user, { name })
    },
    changePassword(id, version, passwordHash) {
      const user = records.get(id)
      if (user.sessionVersion !== version) return null
      return Object.assign(user, { passwordHash, sessionVersion: version + 1 })
    },
  }
  const store = new session.MemoryStore()
  const app = createApp({ accounts: { users, store }, secret: randomUUID(), ...options })
  const browser = () => request.agent(app).set('X-PulseWatch-Request', '1')
  return { app, users, browser }
}

function cookie(response) {
  return response.headers['set-cookie'][0].split(';')[0]
}

// # Registration, identity normalization and isolation
test('register hashes the password and returns only public account fields', async () => {
  const { users, browser } = fixture()
  const client = browser()
  const response = await client
    .post(root + '/register')
    .send(signup)
    .expect(201)
  const { user } = response.body
  assert.deepEqual(Object.keys(user).sort(), ['createdAt', 'email', 'id', 'name'])
  assert.equal(user.email, login.email)
  assert.equal(user.name, 'Sam')
  assert.match(users.findById(user.id).passwordHash, /^\$argon2id\$/)
  assert.match(response.headers['set-cookie'][0], /HttpOnly; SameSite=Lax/)
  await client
    .get(root + '/me')
    .expect('Cache-Control', 'no-store')
    .expect(200, response.body)
  await browser()
    .post(root + '/register')
    .send({ ...signup, ...login })
    .expect(409)
})

test('a profile update cannot target another user or change protected fields', async () => {
  const { browser } = fixture()
  const a = browser()
  const b = browser()
  await a
    .post(root + '/register')
    .send(signup)
    .expect(201)
  const second = await b
    .post(root + '/register')
    .send({ ...signup, email: 'b@example.com' })
    .expect(201)
  await a
    .patch(root + '/me')
    .send({ name: 'New', id: second.body.user.id })
    .expect(400)
  await a
    .patch(root + '/me')
    .send({ name: 'New', email: 'new@example.com' })
    .expect(400)
  await a
    .patch(root + '/me')
    .send({ name: ' Alex ' })
    .expect(200)
  assert.equal((await a.get(root + '/me')).body.user.name, 'Alex')
  await b.get(root + '/me').expect(200, second.body)
})

test('a concurrent password change stops an already authorized name update', async () => {
  const { users, browser } = fixture()
  const a = browser()
  await a
    .post(root + '/register')
    .send(signup)
    .expect(201)
  const update = users.updateName
  users.updateName = (id, version, name) => {
    users.findById(id).sessionVersion++
    return update(id, version, name)
  }
  await a
    .patch(root + '/me')
    .send({ name: 'Old session' })
    .expect(401)
  assert.equal(users.findByEmail(login.email).name, 'Sam')
  await a.get(root + '/me').expect(401)
})

// # Session rotation, revocation and replay
test('login rotates the cookie and logout destroys it on the server', async () => {
  const { app, browser } = fixture()
  const client = browser()
  const first = await client
    .post(root + '/register')
    .send(signup)
    .expect(201)
  const second = await client
    .post(root + '/login')
    .send(login)
    .expect(200)
  assert.notEqual(cookie(first), cookie(second))
  await request(app)
    .get(root + '/me')
    .set('Cookie', cookie(first))
    .expect(401)
  await client.post(root + '/logout').expect(204)
  await request(app)
    .get(root + '/me')
    .set('Cookie', cookie(second))
    .expect(401)
  await client
    .patch(root + '/me')
    .send({ name: 'X' })
    .expect(401)
})

test('changing a password keeps only the new session and rejects the old password', async () => {
  const { browser } = fixture()
  const a = browser()
  const b = browser()
  const first = await a
    .post(root + '/register')
    .send(signup)
    .expect(201)
  await b
    .post(root + '/login')
    .send(login)
    .expect(200)
  await a
    .patch(root + '/password')
    .send({ ...changed, currentPassword: 'wrong' })
    .expect(400)
  await b.get(root + '/me').expect(200)
  const next = await a
    .patch(root + '/password')
    .send(changed)
    .expect(200)
  assert.notEqual(cookie(first), cookie(next))
  await a.get(root + '/me').expect(200)
  await b.get(root + '/me').expect(401)
  await b
    .post(root + '/login')
    .send(login)
    .expect(401)
  await b
    .post(root + '/login')
    .send({ ...login, password: changed.newPassword })
    .expect(200)
})

test('invalid email and password combinations have the same login response', async () => {
  const { browser } = fixture()
  await browser()
    .post(root + '/register')
    .send(signup)
    .expect(201)
  const wrong = await browser()
    .post(root + '/login')
    .send({ ...login, password: 'incorrect' })
    .expect(401)
  await browser()
    .post(root + '/login')
    .send({ ...login, email: 'other@example.com' })
    .expect(401, wrong.body)
})

// # Input validation, transport and request limits
test('reject missing signing keys and disable authentication without a database', async () => {
  assert.throws(() => readConfig({ MONGODB_URI: 'mongodb://localhost' }), /SESSION_SECRET/)
  await request(createApp())
    .get(root + '/me')
    .expect(503)
})

test('reject foreign requests and validate account inputs without echoing passwords', async () => {
  const { app, browser } = fixture()
  await request(app)
    .post(root + '/register')
    .send(signup)
    .expect(403)
  await browser()
    .post(root + '/login')
    .set('Sec-Fetch-Site', 'cross-site')
    .send(login)
    .expect(403)
  const invalid = await browser()
    .post(root + '/register')
    .send({ name: ' ', email: 'x', password: 'too-short' })
    .expect(400)
  assert.deepEqual(Object.keys(invalid.body.error.fields).sort(), ['email', 'name', 'password'])
  assert.doesNotMatch(invalid.text, /too-short/)
})

test('production rejects plain HTTP and ignores forwarded headers without a trusted proxy', async () => {
  const { browser, users } = fixture({ secure: true })
  await browser()
    .post(root + '/register')
    .set('X-Forwarded-Proto', 'https')
    .send(signup)
    .expect(403)
  assert.equal(users.findByEmail(login.email), undefined)
})

test('production cookies are secure over a trusted TLS proxy', async () => {
  const { browser } = fixture({ secure: true, trustProxy: true })
  const response = await browser()
    .post(root + '/register')
    .set('X-Forwarded-Proto', 'https')
    .send(signup)
    .expect(201)
  assert.match(response.headers['set-cookie'][0], /; Secure;/)
})

test('high request volume is throttled before expensive password work', async () => {
  const client = fixture().browser()
  for (let i = 0; i < 15; i++)
    await client
      .post(root + '/login')
      .send({})
      .expect(400)
  await client
    .post(root + '/login')
    .send({})
    .expect(429)
})
