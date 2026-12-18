import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { readConfig } from './config/env.js'

const { PORT } = readConfig(process.env)
const clientDir = fileURLToPath(new URL('../../client/dist/', import.meta.url))
const app = createApp({ clientDir })

app.listen(PORT, (error) => {
  if (error) throw error
  console.log(`PulseWatch API listening on port ${PORT}`)
})
