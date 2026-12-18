import mongoose from 'mongoose'

// # Share one connection pool across requests
export async function connectDatabase(uri) {
  const connection = mongoose.createConnection()
  connection.on('error', () => console.error('MongoDB connection error.'))
  try {
    await connection.openUri(uri, {
      dbName: 'pulsewatch',
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 10,
      bufferCommands: false,
    })
    return connection
  } catch {
    await connection.destroy().catch(() => {})
    // Driver errors can include credentials or host details.
    throw new Error(
      'MongoDB connection failed. Check server/.env, network access and database user.',
    )
  }
}

// # Verify a live database round trip without writing any data
export async function databaseStatus(connection) {
  if (!connection) return 'unconfigured'
  if (connection.readyState !== 1) return 'unavailable'
  try {
    const result = await connection.db.command({ ping: 1 }, { timeoutMS: 2000 })
    return result.ok === 1 ? 'connected' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}
