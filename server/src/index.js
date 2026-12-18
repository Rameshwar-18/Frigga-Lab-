import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { readConfig } from './config/env.js'
import { connectDatabase } from './config/database.js'

// # Connect before serving requests when MongoDB is configured
const { PORT, MONGODB_URI } = readConfig(process.env)
const database = MONGODB_URI ? await connectDatabase(MONGODB_URI) : undefined
console.log(database ? 'MongoDB connected.' : 'MongoDB not configured. API-only mode.')
const clientDir = fileURLToPath(new URL('../../client/dist/', import.meta.url))
const app = createApp({ clientDir, database })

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
