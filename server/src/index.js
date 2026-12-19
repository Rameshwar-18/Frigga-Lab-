import { fileURLToPath } from 'node:url'
import { readConfig } from './config/env.js'
import { openRuntime } from './runtime.js'

// # The standalone server owns the HTTP listener and its shutdown lifecycle.
const config = readConfig(process.env)
const { PORT } = config
const clientDir = fileURLToPath(new URL('../../client/dist/', import.meta.url))
const { app, database } = await openRuntime(config, process.env, { clientDir })
console.log(database ? 'MongoDB connected.' : 'MongoDB not configured. API-only mode.')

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
