import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { recentIncidents } from '../src/modules/incidents/history.js'

export async function verifyIncidents({ app, client, Monitor, Incident, store }) {
  const root = '/api/v1/incidents'
  const created = await client
    .post('/api/v1/monitors')
    .send({ name: 'Checkout', targetId: 'local-api', intervalSec: 60 })
    .expect(201)
  const monitorId = created.body.monitor.id
  const path = '/api/v1/monitors/' + monitorId
  const history = async (query = {}) =>
    (await client.get(root).query(query).expect('Cache-Control', 'no-store').expect(200)).body
  const failure = { outcome: 'failure', httpStatus: 503, errorCode: 'HTTP' }
  const success = { outcome: 'success', httpStatus: 200, latencyMs: 20 }

  // # Use real leases and transactions with past slots to avoid waiting between probes.
  const start = Date.now() - 30 * 60000
  async function schedule(at) {
    await Monitor.updateOne({ _id: monitorId }, { $set: { nextCheckAt: new Date(at) } })
  }
  async function probe(result) {
    const job = await store.claim(new Date())
    assert.equal(String(job._id), monitorId)
    const at = job.nextCheckAt
    assert.equal(await store.finish(job, at, new Date(+at + 100), result), true)
    return job
  }
  await schedule(start)
  await probe(failure)
  assert.deepEqual((await history()).incidents, [])
  await probe({ outcome: 'missed', errorCode: 'INTERNAL' })
  await probe(failure)
  assert.deepEqual((await history()).incidents, [])
  const confirmed = await probe(failure)
  assert.equal(await store.finish(confirmed, new Date(), new Date(), failure), false)
  await probe(failure)
  await probe({ outcome: 'missed', errorCode: 'INTERNAL' })
  const open = await history({ state: 'open', monitorId })
  assert.equal(open.incidents.length, 1)
  const [incident] = open.incidents
  assert.equal(Date.parse(incident.startedAt), start + 120100)
  assert.equal(Date.parse(incident.detectedAt), start + 180100)
  assert.equal(incident.durationMs, open.asOf - Date.parse(incident.startedAt))
  assert.equal(incident.reason, 'HTTP 503')
  assert.equal(incident.endedAt, null)
  // # The chart must include an outage that began before the selected period.
  const boundary = start + 300000
  const ongoing = await recentIncidents(Incident, monitorId, boundary, open.asOf)
  assert.deepEqual(
    ongoing.map((row) => row.id),
    [incident.id],
  )
  assert.equal(ongoing[0].durationMs, incident.durationMs)
  await probe(success)
  assert.deepEqual((await history({ state: 'open' })).incidents, [])
  const resolved = await history({ state: 'resolved' })
  assert.equal(resolved.incidents[0].id, incident.id)
  assert.equal(resolved.incidents[0].durationMs, 240000)
  // # One millisecond of overlap counts. Recovery at the left edge does not.
  const recovered = Date.parse(resolved.incidents[0].endedAt)
  const overlap = await recentIncidents(Incident, monitorId, recovered - 1, resolved.asOf)
  assert.equal(overlap[0].durationMs, 240000)
  assert.deepEqual(await recentIncidents(Incident, monitorId, recovered, resolved.asOf), [])
  const report = await client.get(path + '/checks?range=1h').expect(200)
  assert.deepEqual(report.body.incidents, resolved.incidents)

  // # A late success cannot turn a pause into a recovery. Resume starts a fresh streak.
  await probe(failure)
  await probe({ outcome: 'failure', errorCode: 'TIMEOUT' })
  const late = await store.claim(new Date())
  await client.patch(path).send({ enabled: false }).expect(200)
  assert.equal(await store.finish(late, new Date(), new Date(), success), false)
  await client.patch(path).send({ enabled: true }).expect(200)
  await schedule(start + 15 * 60000)
  await probe(failure)
  await probe(failure)
  await client.delete(path).expect(204)
  const stopped = await history({ state: 'interrupted', monitorId })
  assert.deepEqual(
    stopped.incidents.map((row) => row.interruptedBy),
    ['archive', 'pause'],
  )
  assert.equal(stopped.incidents[1].reason, 'Timeout')
  assert.ok(stopped.monitors.some((m) => m.id === monitorId && m.archived))
  assert.equal((await history()).incidents.length, 3)

  // # Archived history must be private, even if another user knows the monitor ID.
  await request(app).get(root).expect(401)
  for (const query of [
    { page: 0 },
    { state: 'unknown' },
    { monitorId: 'invalid' },
    { ownerId: monitorId },
  ]) {
    await client.get(root).query(query).expect(400)
  }
  const other = request.agent(app).set('X-PulseWatch-Request', '1')
  await other
    .post('/api/v1/auth/register')
    .send({ name: 'Other', email: 'other@example.com', password: randomUUID() })
    .expect(201)
  await other.get(root).query({ monitorId }).expect(404)
  const empty = await other.get(root).expect(200)
  assert.deepEqual(empty.body.monitors, [])
  assert.deepEqual(empty.body.incidents, [])

  // # Older incidents remain available after raw checks expire. Page boundaries are stable.
  await Incident.insertMany(
    Array.from({ length: 18 }, (_, i) => {
      const at = start - (10 + i) * 86400000
      return {
        monitorId,
        startedAt: at,
        detectedAt: at + 60000,
        endedAt: at + 120000,
        outcome: 'resolved',
        reason: 'Timeout',
      }
    }),
  )
  const first = await history()
  const second = await history({ page: 2 })
  assert.equal(first.hasMore, true)
  assert.equal(second.hasMore, false)
  assert.equal(second.incidents.length, 1)
  assert.equal(new Set([...first.incidents, ...second.incidents].map((row) => row.id)).size, 21)
}
