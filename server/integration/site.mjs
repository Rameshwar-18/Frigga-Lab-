import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { readTargets } from '../src/config/targets.js'
import { createAccounts } from '../src/modules/auth/accounts.js'
import { createAlerts } from '../src/modules/alerts/model.js'
import { createIncidentModel } from '../src/modules/incidents/model.js'
import { createCheckModel } from '../src/modules/monitors/checks.js'
import { createMonitorModel } from '../src/modules/monitors/model.js'
import { createStatusPageModel } from '../src/modules/status/model.js'
import { createProbe } from '../src/monitoring/probe.js'
import { runCheck } from '../src/monitoring/runner.js'
import { workerStore } from '../src/monitoring/store.js'

async function listen(handler) {
  const server = http.createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server
}

// # Start the built client and API with a disposable database and preview alerts.
// No server .env, SMTP account or real customer endpoint participates in this test.
export async function startSite(t) {
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } })
  let db, endpoint, web
  t.after(async () => {
    web?.close()
    endpoint?.close()
    await db?.close()
    await replica.stop()
  })
  db = await connectDatabase(replica.getUri())
  let code = 200
  endpoint = await listen((_req, res) => res.writeHead(code).end())
  const config = { NODE_ENV: 'development', PORT: endpoint.address().port }
  const targets = readTargets(config)
  const Monitor = await createMonitorModel(db)
  const Check = await createCheckModel(db)
  const Incident = await createIncidentModel(db)
  const alerts = await createAlerts(db, null)
  const app = createApp({
    clientDir: fileURLToPath(new URL('../../client/dist/', import.meta.url)),
    database: db,
    accounts: await createAccounts(db),
    secret: randomUUID(),
    StatusPage: await createStatusPageModel(db),
    Monitor,
    Check,
    Incident,
    targets,
    alerts,
  })
  web = await listen(app)
  const store = workerStore(db, Monitor, Check, ['local-api'], Incident, alerts)
  const catalog = new Map(targets.map((target) => [target.id, target]))
  const probe = createProbe(config)
  // # Make only the fixture due now. Run the real probe and transaction on
  // wall time. The separate worker suite tests the full one-minute interval.
  async function check(status) {
    code = status
    const now = () => new Date()
    const slot = now()
    await Monitor.updateOne({ targetId: 'local-api' }, { $set: { nextCheckAt: slot } })
    const job = await store.claim(now())
    assert.ok(job, 'Expected a due monitor')
    assert.deepEqual(job.nextCheckAt, slot)
    const saved = await runCheck(job, { store, targets: catalog, probe, now })
    assert.equal(saved, true)
  }
  return { origin: 'http://127.0.0.1:' + web.address().port, check }
}
