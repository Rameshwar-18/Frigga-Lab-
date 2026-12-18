import { Router } from 'express'
import { databaseStatus } from '../../config/database.js'

export const healthRouter = Router()

// # Liveness checks the API process alone
healthRouter.get('/', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ service: 'pulsewatch-api', status: 'ok' })
})

// # Readiness also requires MongoDB
healthRouter.get('/ready', async (req, res) => {
  const database = await databaseStatus(req.app.locals.database)
  const ready = database === 'connected'
  res
    .set('Cache-Control', 'no-store')
    .status(ready ? 200 : 503)
    .json({
      service: 'pulsewatch-api',
      status: ready ? 'ready' : 'not_ready',
      database,
    })
})
