import express from 'express'
import { notFound, handleError } from './middleware/errors.js'
import { healthRouter } from './modules/health/router.js'

export function createApp({ clientDir } = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api', express.json({ limit: '32kb' }))
  app.use('/api/v1/health', healthRouter)
  app.use('/api', notFound)

  if (clientDir) app.use(express.static(clientDir))
  app.use(notFound)
  app.use(handleError)
  return app
}
