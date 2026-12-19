import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import nodemailer from 'nodemailer'
import { SMTPServer } from 'smtp-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { createAccounts } from '../src/modules/auth/accounts.js'
import { createMonitorModel } from '../src/modules/monitors/model.js'
import { createCheckModel } from '../src/modules/monitors/checks.js'
import { createIncidentModel } from '../src/modules/incidents/model.js'
import { createAlerts } from '../src/modules/alerts/model.js'
import { smtpSender } from '../src/modules/alerts/mail.js'
import { deliverNext } from '../src/modules/alerts/delivery.js'
import { workerStore } from '../src/monitoring/store.js'

// # Capture actual SMTP envelopes and message bodies on loopback. This test
// has no upstream relay, Atlas connection or dependency on developer secrets.
test('verified notifications, SMTP delivery, retries and account isolation', async (t) => {
  const inbox = []
  const smtp = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    disableReverseLookup: true,
    onData(stream, session, done) {
      let body = ''
      stream.on('data', (chunk) => (body += chunk.toString()))
      stream.on('end', () => {
        inbox.push({ to: session.envelope.rcptTo[0].address, body })
        done()
      })
    },
  })
  await new Promise((resolve, reject) => {
    smtp.once('error', reject)
    smtp.listen(0, '127.0.0.1', resolve)
  })
  t.after(() => new Promise((resolve) => smtp.close(resolve)))
  const transport = nodemailer.createTransport({
    host: '127.0.0.1',
    port: smtp.server.address().port,
    secure: false,
    ignoreTLS: true,
  })
  const send = smtpSender(transport, 'alerts@example.com')
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } })
  const db = await connectDatabase(replica.getUri())
  t.after(async () => {
    await db.close()
    await replica.stop()
  })
  const accounts = await createAccounts(db)
  const Monitor = await createMonitorModel(db)
  const Check = await createCheckModel(db)
  const Incident = await createIncidentModel(db)
  const alerts = await createAlerts(db, send)
  const { Alert, User } = alerts
  const store = workerStore(db, Monitor, Check, ['api'], Incident, alerts)
  const app = createApp({
    accounts,
    Monitor,
    Check,
    Incident,
    alerts,
    secret: randomUUID(),
    targets: [{ id: 'api', label: 'Store' }],
  })
  const root = '/api/v1/notifications'
  async function register(email) {
    const client = request.agent(app).set('X-PulseWatch-Request', '1')
    await client
      .post('/api/v1/auth/register')
      .send({ name: 'Tester', email, password: randomUUID() })
      .expect(201)
    return client
  }
  const client = await register('owner@example.com')
  const other = await register('other@example.com')
  const feed = async (agent) =>
    (await agent.get(root).expect(200).expect('Cache-Control', 'no-store')).body
  await request(app).get(root).expect(401)
  await client
    .patch(root + '/email')
    .send({ enabled: true })
    .expect(409)
  await client
    .post(root + '/code')
    .send({ email: 'other@example.com' })
    .expect(400)
  await client
    .post(root + '/code')
    .send({})
    .expect(204)
  await client
    .post(root + '/code')
    .send({})
    .expect(429)
  assert.equal(inbox.length, 1)
  const code = inbox[0].body.match(/code is (\d{6})/)[1]
  assert.ok(!JSON.stringify(await feed(client)).includes(code))
  await client
    .post(root + '/confirm')
    .send({ code: '000000' })
    .expect(400)
  await client
    .post(root + '/confirm')
    .send({ code })
    .expect(204)
  await client
    .post(root + '/confirm')
    .send({ code })
    .expect(400)
  assert.equal((await feed(client)).enabled, true)
  const created = await client
    .post('/api/v1/monitors')
    .send({ name: 'Checkout', targetId: 'api', intervalSec: 60 })
    .expect(201)
  const monitorId = created.body.monitor.id
  await Monitor.updateOne(
    { _id: monitorId },
    { $set: { nextCheckAt: new Date(Date.now() - 3600000) } },
  )
  const fail = { outcome: 'failure', httpStatus: 503, errorCode: 'HTTP' }
  const success = { outcome: 'success', httpStatus: 200, latencyMs: 10 }
  async function probe(result) {
    const job = await store.claim(new Date())
    assert.equal(await store.finish(job, job.nextCheckAt, job.nextCheckAt, result), true)
  }
  await probe(fail)
  assert.equal(await Alert.countDocuments(), 0)
  await probe(fail)
  await probe(fail)
  await probe(success)
  assert.equal((await feed(client)).unread, 2)
  assert.equal((await feed(other)).notifications.length, 0)
  await other
    .patch(root + '/read')
    .send({})
    .expect(204)
  assert.equal((await feed(client)).unread, 2)
  await client
    .patch(root + '/read')
    .send({})
    .expect(204)
  assert.equal((await feed(client)).unread, 0)
  assert.equal(inbox.length, 1)

  // # A temporary SMTP error delays recovery, even across competing workers.
  const now = Date.now()
  const transient = {
    ...alerts,
    send: async () => {
      throw Object.assign(Error(), { responseCode: 451 })
    },
  }
  await deliverNext(transient, new Date(now))
  const opening = await Alert.findOne({ event: 'opened' })
  assert.equal(opening.attempts, 1)
  assert.equal(+opening.nextAttemptAt, now + 30000)
  await deliverNext(alerts, new Date(now + 1000))
  assert.equal(inbox.length, 1)
  const later = new Date(now + 40000)
  await Promise.all([deliverNext(alerts, later), deliverNext(alerts, later)])
  await deliverNext(alerts, new Date(now + 50000))
  assert.equal(inbox.length, 3)
  assert.ok(inbox.every((mail) => mail.to === 'owner@example.com'))
  assert.match(inbox[1].body, /Subject: \[PulseWatch\] Checkout is down/)
  assert.match(inbox[1].body, /HTTP 503/)
  assert.match(inbox[2].body, /Subject: \[PulseWatch\] Checkout recovered/)
  // # Three failed one-minute samples precede recovery. Count from the first.
  assert.match(inbox[2].body, /Duration: 180 seconds/)
  assert.equal(await Alert.countDocuments({ deliveryState: 'accepted' }), 2)
  assert.equal(await deliverNext(alerts, new Date(now + 60000)), false)

  // # Opting out cancels pending mail. The private inbox continues to work.
  await probe(fail)
  await probe(fail)
  await client
    .patch(root + '/email')
    .send({ enabled: false })
    .expect(204)
  await probe(success)
  await client
    .patch(root + '/email')
    .send({ enabled: true })
    .expect(204)
  await deliverNext(alerts)
  assert.equal(await Alert.countDocuments({ deliveryState: 'cancelled' }), 1)
  assert.equal(await Alert.countDocuments({ deliveryState: 'off' }), 1)
  assert.equal(inbox.length, 3)
  assert.equal((await feed(client)).unread, 2)
  assert.equal(await User.countDocuments({ emailVerifiedAt: { $ne: null } }), 1)

  // # Exercise the entire retry budget without sleeping for real minutes.
  await probe(fail)
  await probe(fail)
  const queued = await Alert.findOne({ deliveryState: 'queued' })
  let due = Date.now()
  for (const delay of [30000, 120000, 600000]) {
    assert.equal(await deliverNext(transient, new Date(due)), true)
    due += delay
    const waiting = await Alert.findById(queued._id)
    assert.equal(waiting.deliveryState, 'queued')
    assert.equal(+waiting.nextAttemptAt, due)
    assert.equal(await deliverNext(transient, new Date(due - 1)), false)
  }
  await deliverNext(transient, new Date(due))
  const exhausted = await Alert.findById(queued._id)
  assert.equal(exhausted.attempts, 4)
  assert.equal(exhausted.deliveryState, 'failed')
  assert.equal(exhausted.nextAttemptAt, null)
  assert.equal(await deliverNext(alerts, new Date(due + 3600000)), false)

  // # Permanent refusal stops at the first attempt, even after reclaiming a stale lease.
  await probe(success)
  await Alert.updateOne(
    { deliveryState: 'queued' },
    { $set: { deliveryState: 'sending', leaseToken: 'stale', nextAttemptAt: new Date(0) } },
  )
  const refused = {
    ...alerts,
    send: async () => {
      throw Object.assign(Error(), { responseCode: 550 })
    },
  }
  await deliverNext(refused)
  assert.equal(
    await Alert.countDocuments({ deliveryState: 'failed', attempts: 1, event: 'resolved' }),
    1,
  )
  assert.equal(inbox.length, 3)

  // # Concurrent guesses must not bypass the five-attempt budget.
  await other
    .post(root + '/code')
    .send({})
    .expect(204)
  const secondCode = inbox.at(-1).body.match(/code is (\d{6})/)[1]
  await Promise.all(
    Array.from({ length: 6 }, () =>
      other
        .post(root + '/confirm')
        .send({ code: '000000' })
        .expect(400),
    ),
  )
  await other
    .post(root + '/confirm')
    .send({ code: secondCode })
    .expect(400)
  assert.equal((await User.findOne({ email: 'other@example.com' })).codeAttempts, 5)
  await User.updateOne(
    { email: 'other@example.com' },
    { $set: { codeAttempts: 0, codeExpiresAt: new Date(0) } },
  )
  await other
    .post(root + '/confirm')
    .send({ code: secondCode })
    .expect(400)
  assert.equal((await feed(other)).verified, false)
})
