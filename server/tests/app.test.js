import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { readConfig } from '../src/config/env.js'

// # API liveness and input handling
const app = createApp()

test('API health responds without a database or cached result', async () => {
  const response = await request(app)
    .get('/api/v1/health')
    .expect(200)
    .expect('Cache-Control', 'no-store')
    .expect('Content-Type', /json/)
  assert.deepEqual(response.body, { service: 'pulsewatch-api', status: 'ok' })
})

test('unknown API routes return a JSON 404', async () => {
  const response = await request(app).get('/api/v1/missing').expect(404)
  assert.equal(response.body.error.code, 'NOT_FOUND')
})

// # Bookmarked workspace pages load React even on a direct request to Express
test('workspace links survive a refresh without turning API errors into HTML', async () => {
  const clientDir = fileURLToPath(new URL('../../client/', import.meta.url))
  const web = request(createApp({ clientDir }))
  for (const path of [
    '/dashboard',
    '/monitors',
    '/incidents',
    '/status-page',
    '/status/demo-services',
    '/notifications',
    '/monitors/0123456789abcdef01234567',
    '/account',
    '/health',
  ]) {
    const page = await web.get(path).expect(200).expect('Content-Type', /html/)
    assert.match(page.text, /id="root"/)
  }
  await web.get('/api/v1/dashboard').expect(404).expect('Content-Type', /json/)
})

test('malformed and oversized JSON get distinct client errors', async () => {
  for (const [body, status, code] of [
    ['{', 400, 'INVALID_JSON'],
    [JSON.stringify({ value: 'x'.repeat(33000) }), 413, 'BODY_TOO_LARGE'],
  ]) {
    const response = await request(app)
      .post('/api/v1/missing')
      .type('json')
      .send(body)
      .expect(status)
    assert.equal(response.body.error.code, code)
  }
})

// # Server configuration
test('port configuration accepts valid ports and rejects invalid overrides', () => {
  assert.equal(readConfig({}).PORT, 4000)
  assert.equal(readConfig({ PORT: '4100' }).PORT, 4100)
  for (const PORT of ['0', '-1', '1.2', '65536', 'text']) {
    assert.throws(() => readConfig({ PORT }), /PORT/)
  }
})
