import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { readConfig } from './config/env.js'
import { readTargets } from './config/targets.js'
import { connectDatabase } from './config/database.js'
import { createAccounts } from './modules/auth/accounts.js'
import { createMonitorModel } from './modules/monitors/model.js'
import { createCheckModel } from './modules/monitors/checks.js'
import { createIncidentModel } from './modules/incidents/model.js'
import { createAlerts } from './modules/alerts/model.js'
import { createMailer } from './modules/alerts/mail.js'
import { createStatusPageModel } from './modules/status/model.js'

// # Connect before serving requests when MongoDB is configured
const config = readConfig(process.env)
const send = createMailer(process.env)
const targets = readTargets(config)
const { PORT, MONGODB_URI, SESSION_SECRET, NODE_ENV, TRUST_PROXY } = config
const database = MONGODB_URI ? await connectDatabase(MONGODB_URI) : undefined
console.log(database ? 'MongoDB connected.' : 'MongoDB not configured. API-only mode.')
const clientDir = fileURLToPath(new URL('../../client/dist/', import.meta.url))
// # The database-free preview exposes service health, but cannot sign users in
const accounts = database ? await createAccounts(database) : undefined
const Monitor = database ? await createMonitorModel(database) : undefined
const Check = database ? await createCheckModel(database) : undefined
const Incident = database ? await createIncidentModel(database) : undefined
const app = createApp({
  StatusPage: database ? await createStatusPageModel(database) : undefined,
  alerts: database ? await createAlerts(database, send) : undefined,
  clientDir,
  database,
  accounts,
  Monitor,
  Check,
  Incident,
  targets,
  secret: SESSION_SECRET,
  secure: NODE_ENV === 'production',
  trustProxy: TRUST_PROXY === '1',
})

const server = app.listen(PORT, (error) => {
  if (error) throw error
  console.log(`PulseWatch API listening on port ${PORT}`)
})

// # Drain HTTP requests before closing MongoDB
function shutdown() {
  server.close(async () => {
    await database?.close()
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
