import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import http from 'node:http'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { readTargets } from '../src/config/targets.js'
import { createAccounts } from '../src/modules/auth/accounts.js'
import { createMonitorModel } from '../src/modules/monitors/model.js'
import { createCheckModel } from '../src/modules/monitors/checks.js'
import { workerStore } from '../src/monitoring/store.js'
import { createIncidentModel } from '../src/modules/incidents/model.js'
import { verifyIncidents } from './incidents.mjs'
import { createAlerts } from '../src/modules/alerts/model.js'
import { createStatusPageModel } from '../src/modules/status/model.js'
import { verifyStatusPage } from './status.mjs'

// # Always use a new local replica set. Never read the project's database URI.
test('standalone worker, database transactions and the signed-in API', async (t) => {
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } })
  const uri = replica.getUri()
  const db = await connectDatabase(uri)
  let hits = 0
  const endpoint = http.createServer((req, res) => {
    assert.equal(req.url, '/api/v1/health')
    hits++
    res.writeHead(hits === 1 ? 200 : 503).end()
  })
  t.after(async () => {
    endpoint.close()
    await db.close()
    await replica.stop()
  })
  endpoint.listen(0, '127.0.0.1')
  await once(endpoint, 'listening')
  const PORT = endpoint.address().port
  const config = { NODE_ENV: 'development', PORT }
  const targets = readTargets(config)
  const Monitor = await createMonitorModel(db)
  const Check = await createCheckModel(db)
  const accounts = await createAccounts(db)
  const secret = randomUUID()
  const Incident = await createIncidentModel(db)
  const alerts = await createAlerts(db, null)
  const StatusPage = await createStatusPageModel(db)
  const app = createApp({ accounts, secret, Monitor, Check, Incident, targets, alerts, StatusPage })
  const client = request.agent(app).set('X-PulseWatch-Request', '1')
  await client
    .post('/api/v1/auth/register')
    .send({ name: 'Worker test', email: 'worker@example.com', password: randomUUID() })
    .expect(201)
  const result = await client
    .post('/api/v1/monitors')
    .send({ name: 'Test', targetId: 'local-api', intervalSec: 60 })
    .expect(201)
  const monitorId = result.body.monitor.id
  const path = '/api/v1/monitors/' + monitorId
  const store = workerStore(db, Monitor, Check, ['local-api'], Incident, alerts)
  const now = () => new Date()
  const success = { outcome: 'success', httpStatus: 200, latencyMs: 1 }

  // # A claim lost to a restart or a later pause may not write a sample.
  const claims = await Promise.all([store.claim(now()), store.claim(now())])
  assert.equal(claims.filter(Boolean).length, 1)
  const original = claims.find(Boolean)
  await Monitor.updateOne({ _id: monitorId }, { $set: { leaseUntil: new Date(0) } })
  // # Expiry alone must reject the write, even before another worker changes the token.
  assert.equal(await store.finish(original, now(), now(), success), false)
  assert.equal(await Check.countDocuments({ monitorId }), 0)
  const expired = await Monitor.findById(monitorId)
  assert.equal(expired.leaseToken, original.leaseToken)
  assert.deepEqual(expired.nextCheckAt, original.nextCheckAt)
  const reclaimed = await store.claim(now())
  assert.notEqual(reclaimed.leaseToken, original.leaseToken)
  assert.equal(await store.finish(original, now(), now(), success), false)
  await client.patch(path).send({ enabled: false }).expect(200)
  assert.equal(await store.finish(reclaimed, now(), now(), success), false)
  assert.equal(await Check.countDocuments(), 0)
  await client.patch(path).send({ enabled: true }).expect(200)

  // # Launch the actual worker entry point. No frontend or browser drives this interval.
  const worker = spawn(
    process.execPath,
    [fileURLToPath(new URL('../src/worker.js', import.meta.url))],
    {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        MAIL_MODE: 'preview',
        PORT: String(PORT),
        PROBE_TARGETS: '[]',
        MONGODB_URI: uri,
        SESSION_SECRET: secret,
      },
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
    },
  )
  try {
    const deadline = Date.now() + 100000
    while ((await Check.countDocuments({ monitorId })) < 2) {
      assert.equal(worker.exitCode, null, 'Worker stopped early')
      assert.ok(Date.now() < deadline, 'Timed out waiting for two scheduled checks')
      await sleep(500)
    }
  } finally {
    if (worker.exitCode === null) {
      const exited = once(worker, 'exit')
      worker.kill('SIGTERM')
      await exited
    }
  }
  const history = await client.get(path + '/checks').expect(200)
  const [second, first] = history.body.checks
  assert.equal(hits, 2)
  assert.deepEqual([first.httpStatus, second.httpStatus], [200, 503])
  assert.equal(Date.parse(second.scheduledAt) - Date.parse(first.scheduledAt), 60000)
  assert.ok(Number.isInteger(first.latencyMs))
  assert.doesNotMatch(history.text, /monitorId|leaseToken|127\.0\.0\.1/)
  const current = (await client.get(path).expect(200)).body.monitor
  assert.equal(current.status, 'suspect')
  assert.deepEqual(current.lastCheck, second)
  assert.equal(current.revision, 2)
  // # The list and chart must agree on one success and one HTTP failure.
  const report = await client.get(path + '/checks?range=24h').expect(200)
  assert.equal(report.body.analytics.successRate, 50)
  assert.equal(report.body.analytics.averageMs, first.latencyMs)
  assert.deepEqual(report.body.checks, history.body.checks)
  assert.doesNotMatch(report.text, /monitorId|ownerId|leaseToken|127\.0\.0\.1/)
  const list = await client.get('/api/v1/monitors').expect(200)
  assert.equal(list.body.monitors[0].success24h, 50)

  // # Force a duplicate sample. A failed insert must roll back the monitor update.
  const duplicateSlot = new Date(second.scheduledAt)
  await Monitor.updateOne({ _id: monitorId }, { $set: { nextCheckAt: duplicateSlot } })
  const duplicate = await store.claim(now())
  await assert.rejects(
    store.finish(duplicate, duplicateSlot, now(), {
      outcome: 'failure',
      httpStatus: 503,
      errorCode: 'HTTP',
    }),
    { code: 11000 },
  )
  assert.equal(await Incident.countDocuments(), 0)
  assert.equal(await alerts.Alert.countDocuments(), 0)
  const after = await Monitor.findById(monitorId)
  assert.equal(after.state.status, 'suspect')
  assert.deepEqual(after.nextCheckAt, duplicateSlot)
  assert.equal(await Check.countDocuments(), 2)

  // # The 20-row display limit must not truncate the data behind the chart.
  // Add 19 successes and a miss from two hours ago, plus a failure outside the day.
  function older(minutes, observation) {
    const at = new Date(Date.parse(first.checkedAt) - minutes * 60000)
    return { monitorId, checkedAt: at, scheduledAt: at, ...observation }
  }
  await Check.insertMany([
    ...Array.from({ length: 19 }, (_, i) => older(120 + i, success)),
    older(139, { outcome: 'missed', errorCode: 'INTERNAL' }),
    older(1500, { outcome: 'failure', errorCode: 'TIMEOUT' }),
  ])
  const daily = (await client.get(path + '/checks?range=24h').expect(200)).body
  assert.equal(daily.checks.length, 20)
  assert.equal(daily.analytics.success, 20)
  assert.equal(daily.analytics.failure, 1)
  assert.equal(daily.analytics.missed, 1)
  assert.equal(daily.analytics.successRate, 95.24)
  const updatedList = await client.get('/api/v1/monitors').expect(200)
  assert.equal(updatedList.body.monitors[0].success24h, daily.analytics.successRate)
  const hourly = await client.get(path + '/checks?range=1h').expect(200)
  assert.deepEqual(hourly.body.checks, history.body.checks)
  const weekly = await client.get(path + '/checks?range=7d').expect(200)
  assert.equal(weekly.body.analytics.failure, 2)
  await client.delete(path).expect(204)
  assert.equal(await store.finish(duplicate, now(), now(), success), false)
  await client.get(path + '/checks').expect(404)
  await t.test('incident lifecycle, history and account isolation', () =>
    verifyIncidents({ app, client, Monitor, Incident, store }),
  )
  const inbox = await client.get('/api/v1/notifications').expect(200)
  assert.equal(inbox.body.unread, 4)
  assert.ok(inbox.body.notifications.every((row) => row.deliveryState === 'preview'))
  assert.equal(inbox.body.notifications.filter((row) => row.event === 'resolved').length, 1)
  await client.post('/api/v1/notifications/code').send({}).expect(409)
  await t.test('status page publication, privacy and withdrawal', () =>
    verifyStatusPage({ app, client, Monitor, Check, Incident }),
  )
})
