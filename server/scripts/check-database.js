import { randomUUID } from 'node:crypto'
import { connectDatabase, databaseStatus } from '../src/config/database.js'
import { readConfig } from '../src/config/env.js'

// # Opt-in check of the configured database, separate from the test suite
const { MONGODB_URI } = readConfig(process.env)
if (!MONGODB_URI) throw new Error('Set MONGODB_URI in server/.env before running this check.')
const database = await connectDatabase(MONGODB_URI)
const checks = database.collection('connection_checks')
const id = randomUUID()

// # Verify permissions using only a disposable document owned by this run
try {
  if ((await databaseStatus(database)) !== 'connected') throw new Error()
  await checks.insertOne({ _id: id, createdAt: new Date() })
  let deletedCount
  try {
    if (!(await checks.findOne({ _id: id }))) throw new Error()
  } finally {
    deletedCount = (await checks.deleteOne({ _id: id })).deletedCount
  }
  if (deletedCount !== 1) throw new Error()
  console.log('PulseWatch database ping, insert, read and cleanup passed.')
} catch {
  console.error('Database check failed. Verify connectivity and readWrite access to pulsewatch.')
  process.exitCode = 1
} finally {
  await database.close()
}
