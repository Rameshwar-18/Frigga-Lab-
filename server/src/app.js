import express from 'express'
import helmet from 'helmet'
import { notFound, handleError } from './middleware/errors.js'
import { requireUser, sameOriginWrites, sessions } from './middleware/session.js'
import { monitorRouter } from './modules/monitors/router.js'
import { incidentHistory } from './modules/incidents/history.js'
import { alertRouter } from './modules/alerts/router.js'
import { authRouter } from './modules/auth/router.js'
import { healthRouter } from './modules/health/router.js'

// # Attach shared resources without opening connections during tests
export function createApp({
  clientDir,
  database,
  accounts,
  Monitor,
  Check,
  Incident,
  alerts,
  targets = [],
  secret,
  secure = false,
  trustProxy = false,
} = {}) {
  const app = express()
  app.locals.database = database
  app.disable('x-powered-by')
  if (trustProxy) app.set('trust proxy', 1)
  app.use(
    helmet({
      strictTransportSecurity: secure,
      contentSecurityPolicy: {
        directives: { upgradeInsecureRequests: secure ? [] : null },
      },
    }),
  )
  // # Keep private responses out of caches and session data off health checks
  const monitorPaths = [
    '/api/v1/targets',
    '/api/v1/monitors',
    '/api/v1/incidents',
    '/api/v1/notifications',
  ]
  const privatePaths = ['/api/v1/auth', ...monitorPaths]
  app.use(privatePaths, (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    // Production cookies cannot be issued on plain HTTP. Stop before creating an account.
    if (secure && !req.secure) {
      return res.status(403).json({
        error: { code: 'HTTPS_REQUIRED', message: 'Use HTTPS to access your account.' },
      })
    }
    next()
  })
  app.use('/api', express.json({ limit: '32kb' }))
  app.use('/api/v1/health', healthRouter)
  if (accounts) {
    app.use(privatePaths, sameOriginWrites, sessions({ secret, secure, store: accounts.store }))
    app.use('/api/v1/auth', authRouter(accounts.users))
    if (Monitor) {
      app.use(monitorPaths, requireUser(accounts.users))
      if (alerts) app.use('/api/v1/notifications', alertRouter(alerts, secret))
      app.get('/api/v1/incidents', incidentHistory(Monitor, Incident))
      app.use('/api/v1', monitorRouter(Monitor, targets, Check, Incident))
    }
  } else {
    app.use(privatePaths, (_req, res) => {
      res.status(503).json({
        error: { code: 'AUTH_UNAVAILABLE', message: 'Accounts require a database connection.' },
      })
    })
  }
  app.use('/api', notFound)

  // # Allow a hard refresh on any known React page without swallowing API 404s
  if (clientDir) {
    app.use(express.static(clientDir))
    app.get(
      [
        '/login',
        '/register',
        '/account',
        '/dashboard',
        '/monitors',
        '/monitors/:id',
        '/incidents',
        '/notifications',
        '/health',
      ],
      (_req, res) => {
        res.sendFile('index.html', { root: clientDir })
      },
    )
  }
  app.use(notFound)
  app.use(handleError)
  return app
}
