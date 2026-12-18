import express from 'express'
import helmet from 'helmet'
import { notFound, handleError } from './middleware/errors.js'
import { sameOriginWrites, sessions } from './middleware/session.js'
import { authRouter } from './modules/auth/router.js'
import { healthRouter } from './modules/health/router.js'

// # Attach shared resources without opening connections during tests
export function createApp({
  clientDir,
  database,
  accounts,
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
  app.use('/api/v1/auth', (req, res, next) => {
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
    app.use(
      '/api/v1/auth',
      sameOriginWrites,
      sessions({ secret, secure, store: accounts.store }),
      authRouter(accounts.users),
    )
  } else {
    app.use('/api/v1/auth', (_req, res) => {
      res.status(503).json({
        error: { code: 'AUTH_UNAVAILABLE', message: 'Accounts require a database connection.' },
      })
    })
  }
  app.use('/api', notFound)

  // # Allow a hard refresh on any known React page without swallowing API 404s
  if (clientDir) {
    app.use(express.static(clientDir))
    app.get(['/login', '/register', '/account', '/health'], (_req, res) => {
      res.sendFile('index.html', { root: clientDir })
    })
  }
  app.use(notFound)
  app.use(handleError)
  return app
}
