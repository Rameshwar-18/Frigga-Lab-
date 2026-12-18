import { Router } from 'express'

export const healthRouter = Router()

// Liveness only. A successful response says nothing about external services.
healthRouter.get('/', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ service: 'pulsewatch-api', status: 'ok' })
})
