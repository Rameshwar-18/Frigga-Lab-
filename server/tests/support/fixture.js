import { randomUUID } from 'node:crypto'
import session from 'express-session'
import request from 'supertest'
import { createApp } from '../../src/app.js'

// # Exercise real Express, hashing and cookies without connecting to a shared database
export function fixture(options = {}) {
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
