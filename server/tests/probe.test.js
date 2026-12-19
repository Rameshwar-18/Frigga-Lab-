import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import http from 'node:http'
import https from 'node:https'
import test from 'node:test'
import { createProbe, isPublicAddress } from '../src/monitoring/probe.js'

// # The fixture listens only on loopback and never contacts a public website.
async function fixture(t, handler) {
  const server = http.createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const PORT = server.address().port
  const config = { NODE_ENV: 'development', PORT }
  const target = { id: 'local-api', url: `http://127.0.0.1:${PORT}/api/v1/health` }
  return { config, target }
}

test('measure headers, discard an unfinished response and never follow a redirect', async (t) => {
  const calls = []
  const { config, target } = await fixture(t, (req, res) => {
    calls.push(req.url)
    assert.equal(req.method, 'GET')
    assert.equal(req.headers.cookie, undefined)
    assert.equal(req.headers.authorization, undefined)
    if (calls.length === 1) {
      res.writeHead(200)
      res.write('first chunk')
    } else if (calls.length === 2) {
      res.writeHead(302, { location: '/other' }).end()
    } else res.writeHead(503).end()
  })
  const probe = createProbe(config)
  const success = await probe(target)
  assert.equal(success.outcome, 'success')
  assert.equal(success.httpStatus, 200)
  assert.ok(Number.isInteger(success.latencyMs) && success.latencyMs >= 0)
  assert.equal((await probe(target)).httpStatus, 302)
  const down = await probe(target)
  assert.equal(down.errorCode, 'HTTP')
  assert.equal(down.httpStatus, 503)
  assert.equal(down.outcome, 'failure')
  assert.deepEqual(calls, Array(3).fill('/api/v1/health'))
})

test(
  'reject an unexpected protocol switch and release the socket',
  { timeout: 5000 },
  async (t) => {
    const { config, target } = await fixture(t, (_req, res) => {
      res.writeHead(101, { Connection: 'Upgrade', Upgrade: 'websocket' }).end()
    })
    const result = await createProbe(config)(target)
    assert.equal(result.outcome, 'failure')
    assert.equal(result.httpStatus, 101)
  },
)

test('the absolute timeout stops a silent target without inventing an HTTP response', async (t) => {
  const { config, target } = await fixture(t, () => {})
  assert.deepEqual(await createProbe(config, { deadline: 100 })(target), {
    outcome: 'failure',
    errorCode: 'TIMEOUT',
  })
})

test('allow only the exact built-in local URL in development', async (t) => {
  let connections = 0
  const { config, target } = await fixture(t, (_req, res) => {
    connections++
    res.end()
  })
  for (const [settings, endpoint] of [
    [{ ...config, NODE_ENV: 'production' }, target],
    [config, { ...target, id: 'other' }],
    [config, { ...target, url: target.url + '?query=1' }],
    [config, { url: 'https://127.0.0.1/' }],
    [config, { url: 'https://[::1]/' }],
    [config, { url: 'https://example.com:8443/' }],
  ])
    assert.deepEqual(await createProbe(settings)(endpoint), {
      outcome: 'missed',
      errorCode: 'BLOCKED',
    })
  assert.equal(connections, 0)
})

test('public address checks cover special IPv4 and IPv6 networks', () => {
  for (const address of [
    '10.0.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '168.63.129.16',
    '100.64.1.1',
    '192.168.1.1',
    '172.16.0.1',
    '0.0.0.0',
    '::1',
    '::ffff:10.1.1.1',
    'fe80::1',
    'fc00::1',
    '2001:db8::1',
    'ff02::1',
    'not-an-ip',
  ]) {
    assert.equal(isPublicAddress(address), false, address)
  }
  assert.equal(isPublicAddress('8.8.8.8'), true)
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true)
})

// # Simulate an expired certificate without sending traffic to an external host.
test('HTTPS uses one vetted address and verifies the certificate for the original host', async (t) => {
  const target = { id: 'test', url: 'https://example.invalid/health' }
  const resolve = t.mock.fn(async () => [{ address: '8.8.8.8', family: 4 }])
  const get = t.mock.method(https, 'get', () => {
    const request = new EventEmitter()
    queueMicrotask(() =>
      request.emit('error', Object.assign(new Error(), { code: 'CERT_HAS_EXPIRED' })),
    )
    return request
  })
  const result = await createProbe({ NODE_ENV: 'production' }, { resolve })(target)
  assert.deepEqual(result, { outcome: 'failure', errorCode: 'TLS' })
  const [url, options] = get.mock.calls[0].arguments
  assert.equal(url.hostname, 'example.invalid')
  assert.equal(options.rejectUnauthorized, true)
  assert.equal(options.autoSelectFamily, false)
  const answer = await new Promise((accept, reject) => {
    options.lookup(url.hostname, {}, (error, address, family) =>
      error ? reject(error) : accept({ address, family }),
    )
  })
  assert.deepEqual(answer, { address: '8.8.8.8', family: 4 })
  assert.equal(resolve.mock.callCount(), 1)
})

test('reject mixed DNS answers and distinguish internal faults from a DNS failure', async () => {
  const target = { id: 'test', url: 'https://example.invalid/health' }
  const query = (resolve) => createProbe({ NODE_ENV: 'production' }, { resolve })(target)
  const mixed = await query(async () => [
    { address: '8.8.8.8', family: 4 },
    { address: '::1', family: 6 },
  ])
  assert.deepEqual(mixed, { outcome: 'missed', errorCode: 'BLOCKED' })
  const dns = await query(async () => {
    throw Object.assign(new Error(), { code: 'ENOTFOUND' })
  })
  assert.deepEqual(dns, { outcome: 'failure', errorCode: 'DNS' })
  assert.deepEqual(
    await query(async () => {
      throw new Error('unexpected')
    }),
    { outcome: 'missed', errorCode: 'INTERNAL' },
  )
})
