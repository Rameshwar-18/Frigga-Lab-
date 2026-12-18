import express from 'express'
import { notFound, handleError } from './middleware/errors.js'
import { healthRouter } from './modules/health/router.js'

// # Attach shared resources without opening connections during tests
export function createApp({ clientDir, database } = {}) {
  const app = express()
  app.locals.database = database
  app.disable('x-powered-by')
  app.use('/api', express.json({ limit: '32kb' }))
  app.use('/api/v1/health', healthRouter)
  app.use('/api', notFound)

  // # Serve the built client after API routing
  if (clientDir) app.use(express.static(clientDir))
  app.use(notFound)
  app.use(handleError)
  return app
}
