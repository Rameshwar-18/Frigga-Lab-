import assert from 'node:assert/strict'
import test from 'node:test'
import { verifyRelease } from '../scripts/verify-release.js'

const origin = 'https://pulsewatch.example'
const html =
  '<div id="root"></div><script src="/assets/app.js"></script><link href="/assets/app.css">'
const routes = {
  '/dashboard': [html, 'text/html'],
  '/assets/app.js': ['start()', 'text/javascript'],
  '/assets/app.css': ['body {}', 'text/css'],
  '/api/v1/health': [{ service: 'pulsewatch-api', status: 'ok' }],
  '/api/v1/health/ready': [{ database: 'connected', status: 'ready' }],
  '/api/v1/monitors': [{ error: { code: 'SIGN_IN_REQUIRED' } }, 'application/json', 401],
}

// # Simulate proxy responses without publishing a site or sending credentials.
function release(overrides = {}) {
  const pages = { ...routes, ...overrides }
  return verifyRelease(origin, async (address, options) => {
    const url = new URL(address)
    assert.equal(url.origin, origin)
    assert.equal(options.redirect, 'error')
    const [body, type = 'application/json', status = 200, policy = 'private, no-store'] =
      pages[url.pathname]
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': type, 'Cache-Control': policy },
    })
  })
}

test('release check requires a bare HTTPS origin and same-origin assets', async () => {
  await release()
  for (const value of [
    undefined,
    'http://host.example',
    origin + '/dashboard',
    'https://user@host.example',
    origin + '?key=value',
  ]) {
    await assert.rejects(
      verifyRelease(value, () => assert.fail('unexpected request')),
      /Usage/,
    )
  }
  await assert.rejects(
    release({
      '/dashboard': [html.replace('/assets/app.js', 'https://other.example/app.js'), 'text/html'],
    }),
    /bundle reference/,
  )
})

test('release check rejects an HTML fallback, offline database or public monitor data', async () => {
  await assert.rejects(release({ '/assets/app.js': [html, 'text/html'] }), /content type/)
  await assert.rejects(
    release({ '/api/v1/health/ready': [{ database: 'unavailable', status: 'not_ready' }] }),
    /MongoDB/,
  )
  await assert.rejects(release({ '/api/v1/monitors': [{ monitors: [] }] }), /HTTP 200/)
})

test('release check rejects cacheable API responses and redacts malformed JSON', async () => {
  await assert.rejects(
    release({ '/api/v1/health': [{}, 'application/json', 200, 'x-no-store'] }),
    /no-store/,
  )
  await assert.rejects(release({ '/api/v1/health': ['unexpected private content'] }), {
    message: 'Invalid JSON for health',
  })
})
