import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import request from 'supertest'

// # Use a cookie-free client for every public read, including missing pages.
export async function verifyStatusPage({ app, client, Monitor, Check, Incident }) {
  const settings = '/api/v1/status-page'
  const url = '/api/v1/public/status/checkout-health'
  const other = request.agent(app).set('X-PulseWatch-Request', '1')
  await other
    .post('/api/v1/auth/register')
    .send({ name: 'Second owner', email: 'page@example.com', password: randomUUID() })
    .expect(201)
  async function create(agent, targetId, name) {
    const result = await agent
      .post('/api/v1/monitors')
      .send({ name, targetId, intervalSec: 60 })
      .expect(201)
    return result.body.monitor.id
  }
  const id = await create(client, 'local-api', 'Private checkout name')
  const hidden = await create(client, 'local-database', 'Hidden database')
  const foreign = await create(other, 'local-api', 'Other owner')
  const component = { monitorId: id, publicLabel: 'Payments' }
  const page = {
    slug: 'checkout-health',
    title: 'Store services',
    components: [component],
    published: true,
  }
  const put = (agent, data, revision = 0) =>
    agent
      .put(settings)
      .set('If-Match', '"' + revision + '"')
      .send(data)
  await request(app).get(settings).expect(401)
  await request(app).put(settings).set('X-PulseWatch-Request', '1').send(page).expect(401)
  assert.equal((await client.get(settings).expect(200)).body.page, null)
  for (const fields of [
    { slug: '../bad' },
    { ownerId: foreign },
    { components: [] },
    { components: [{ ...component, monitorId: foreign }] },
    { components: [component, component] },
    { components: [component, { monitorId: hidden, publicLabel: 'payments' }] },
    { components: [{ ...component, publicLabel: '  ' }] },
  ]) {
    await put(client, { ...page, ...fields }).expect(400)
  }
  const draft = await put(client, { ...page, published: false }).expect(200)
  assert.equal(draft.body.page.revision, 1)
  const missing = await request(app).get(url).expect(404)
  const absent = await request(app)
    .get(url + '-missing')
    .expect(404)
  assert.deepEqual(missing.body, absent.body)
  const rival = { ...page, components: [{ ...component, monitorId: foreign }] }
  await put(other, rival).expect(409)
  await other
    .post(settings + '/preview')
    .send(page)
    .expect(400)
  const now = Date.now()
  const since = new Date(now - 180000)
  const result = {
    outcome: 'failure',
    errorCode: 'TIMEOUT',
    scheduledAt: new Date(now - 60000),
    checkedAt: new Date(now - 60000),
  }
  await Monitor.updateOne({ _id: id }, { $set: { state: { status: 'down' }, lastCheck: result } })
  await Check.insertMany([
    { ...result, monitorId: id },
    { monitorId: id, scheduledAt: since, checkedAt: since, outcome: 'success' },
    { monitorId: hidden, ...result },
  ])
  await Incident.insertMany(
    [id, hidden, foreign].map((monitorId, i) => ({
      monitorId,
      startedAt: since,
      detectedAt: result.checkedAt,
      outcome: 'open',
      reason: 'INTERNAL-' + i,
    })),
  )

  // # Preview must never publish. The anonymous JSON contains no private identifiers or diagnostics.
  const preview = await client
    .post(settings + '/preview')
    .send(page)
    .expect(200)
  assert.equal(preview.body.components[0].status, 'down')
  await request(app).get(url).expect(404)
  await put(client, page, 1).expect(200)
  const live = await request(app).get(url).expect(200).expect('Cache-Control', 'no-store')
  assert.equal(live.headers['set-cookie'], undefined)
  // # Reject unexpected fields even if their names were never on the private-data checklist.
  for (const report of [preview.body, live.body]) {
    assert.deepEqual(Object.keys(report).sort(), ['asOf', 'components', 'incidents', 'title'])
    assert.deepEqual(Object.keys(report.components[0]).sort(), [
      'hours',
      'publicLabel',
      'status',
      'success24h',
    ])
    assert.deepEqual(Object.keys(report.incidents[0]).sort(), [
      'endedAt',
      'outcome',
      'publicLabel',
      'startedAt',
    ])
    assert.equal(report.components[0].hours.length, 24)
    assert.ok(
      report.components[0].hours.every((value) =>
        ['up', 'down', 'mixed', 'unknown'].includes(value),
      ),
    )
  }
  assert.deepEqual(live.body.components, preview.body.components)
  assert.equal(live.body.components.length, 1)
  assert.equal(live.body.components[0].success24h, 50)
  assert.equal(live.body.components[0].hours.at(-1), 'mixed')
  assert.deepEqual(live.body.incidents, [
    { publicLabel: 'Payments', startedAt: since.toISOString(), endedAt: null, outcome: 'open' },
  ])
  assert.doesNotMatch(
    live.text,
    /Private|Hidden|INTERNAL|TIMEOUT|worker@example|ownerId|monitorId|targetId|local-api|127\.0\.0\.1/,
  )
  for (const value of [id, hidden, foreign]) assert.ok(!live.text.includes(value))
  await other.patch(settings).set('If-Match', '"2"').send({ published: false }).expect(412)

  // # A success updates the same page, then a stale save must not undo withdrawal.
  await Monitor.updateOne(
    { _id: id },
    {
      $set: {
        state: { status: 'up' },
        lastCheck: { ...result, outcome: 'success', checkedAt: new Date() },
      },
    },
  )
  await Incident.updateOne(
    { monitorId: id },
    { $set: { outcome: 'resolved', endedAt: new Date() } },
  )
  const recovered = await request(app).get(url).expect(200)
  assert.equal(recovered.body.components[0].status, 'up')
  assert.equal(recovered.body.incidents[0].outcome, 'resolved')
  await client.patch(settings).set('If-Match', '"2"').send({ published: false }).expect(200)
  await put(client, page, 2).expect(412)
  await request(app).get(url).expect(404)
  // # With two selected services, archiving one must hide its history but keep the other live.
  const storage = { monitorId: hidden, publicLabel: 'Storage' }
  await put(client, { ...page, components: [component, storage] }, 3).expect(200)
  assert.equal((await request(app).get(url).expect(200)).body.components.length, 2)
  await client.delete('/api/v1/monitors/' + id).expect(204)
  const remaining = await request(app).get(url).expect(200)
  assert.deepEqual(
    remaining.body.components.map((row) => row.publicLabel),
    ['Storage'],
  )
  assert.deepEqual(
    remaining.body.incidents.map((row) => row.publicLabel),
    ['Storage'],
  )
  await client.delete('/api/v1/monitors/' + hidden).expect(204)
  await request(app).get(url).expect(404)
  assert.deepEqual((await client.get(settings)).body.page.components, [])
  await put(client, page, 4).expect(400)
}
