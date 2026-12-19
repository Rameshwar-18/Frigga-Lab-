import { readConfig } from './config/env.js'
import { connectDatabase } from './config/database.js'
import { readTargets } from './config/targets.js'
import { createCheckModel } from './modules/monitors/checks.js'
import { createIncidentModel } from './modules/incidents/model.js'
import { createMonitorModel } from './modules/monitors/model.js'
import { createProbe } from './monitoring/probe.js'
import { runWorker } from './monitoring/runner.js'
import { workerStore } from './monitoring/store.js'
import { createAlerts } from './modules/alerts/model.js'
import { createMailer } from './modules/alerts/mail.js'
import { runDelivery } from './modules/alerts/delivery.js'

// # This process owns scheduling and runs even when no dashboard is open.
async function main() {
  const config = readConfig(process.env)
  const send = createMailer(process.env)
  const catalog = readTargets(config)
  if (!config.MONGODB_URI || !catalog.length) {
    if (config.NODE_ENV === 'production') throw new Error('Worker configuration is incomplete.')
    console.log('Checks disabled. Configure MongoDB and at least one target.')
    return
  }
  const targets = new Map(catalog.map((target) => [target.id, target]))
  const controller = new AbortController()
  process.once('SIGINT', () => controller.abort())
  process.once('SIGTERM', () => controller.abort())

  const database = await connectDatabase(config.MONGODB_URI)
  try {
    // # Verify transaction support before making any outbound requests.
    const topology = await database.db.command({ hello: 1 })
    if (!topology.setName && topology.msg !== 'isdbgrid') {
      console.error('Monitoring requires a MongoDB replica set or sharded cluster.')
      process.exitCode = 1
      return
    }
    const Monitor = await createMonitorModel(database)
    const Check = await createCheckModel(database)
    const Incident = await createIncidentModel(database)
    const alerts = await createAlerts(database, send)
    const store = workerStore(database, Monitor, Check, [...targets.keys()], Incident, alerts)
    console.log(`Monitoring worker ready for ${targets.size} approved endpoints.`)
    await Promise.all([
      runWorker({ store, targets, probe: createProbe(config), signal: controller.signal }),
      runDelivery(alerts, controller.signal),
    ])
  } finally {
    await database.close()
  }
}

main().catch(() => {
  console.error(
    'Worker could not start or continue. Check server configuration and MongoDB connectivity.',
  )
  process.exitCode = 1
})
