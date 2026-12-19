import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { readConfig } from '../src/config/env.js'
import { connectDatabase } from '../src/config/database.js'

// # Configuration and secret handling
test('a missing URI allows local API-only development', () => {
  assert.equal(readConfig({}).MONGODB_URI, '')
  assert.equal(readConfig({ MONGODB_URI: '  ' }).MONGODB_URI, '')
})

test('production requires a database before it can advertise a live API', () => {
  assert.throws(() => readConfig({ NODE_ENV: 'production' }), /MONGODB_URI/)
})

test('accept Atlas and local URIs, rejecting invalid settings without revealing a password', () => {
  for (const uri of ['mongodb+srv://demo.example.net/', 'mongodb://localhost:27017']) {
    assert.equal(readConfig({ MONGODB_URI: uri, SESSION_SECRET: 'a'.repeat(48) }).MONGODB_URI, uri)
  }
  assert.throws(
    () => readConfig({ MONGODB_URI: 'https://demo:secret@example.net' }),
    (error) => error.message.includes('MONGODB_URI') && !error.message.includes('secret'),
  )
})

test('a malformed connection has a safe startup error', async () => {
  await assert.rejects(connectDatabase('mongodb://demo:secret@'), (error) => {
    assert.match(error.message, /MongoDB connection failed/)
    assert.doesNotMatch(error.message, /secret/)
    return true
  })
})

// # Readiness probes use a test double and never connect to Atlas
const path = '/api/v1/health/ready'

test('readiness distinguishes a missing URI from a disconnected database', async () => {
  for (const [database, expected] of [
    [undefined, 'unconfigured'],
    [{ readyState: 0 }, 'unavailable'],
  ]) {
    const response = await request(createApp({ database })).get(path).expect(503)
    assert.equal(response.body.database, expected)
    assert.equal(response.body.status, 'not_ready')
  }
})

test('a fresh ping detects lost connectivity and subsequent recovery', async () => {
  let available = false
  const database = {
    readyState: 1,
    db: {
      async command(command, options) {
        assert.deepEqual(command, { ping: 1 })
        assert.equal(options.timeoutMS, 2000)
        if (!available) throw new Error('sensitive network details')
        return { ok: 1 }
      },
    },
  }
  const api = request(createApp({ database }))
  const failed = await api.get(path).expect(503)
  assert.equal(failed.body.database, 'unavailable')
  assert.doesNotMatch(failed.text, /sensitive/)
  await api.get('/api/v1/health').expect(200)
  available = true
  const ready = await api.get(path).expect(200).expect('Cache-Control', 'no-store')
  assert.deepEqual(ready.body, {
    service: 'pulsewatch-api',
    status: 'ready',
    database: 'connected',
  })
})
