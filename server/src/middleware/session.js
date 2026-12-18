import { promisify } from 'node:util'
import session from 'express-session'

const cookieName = 'pulsewatch.sid'

// # Only a signed, opaque session ID goes to the browser
export function sessions({ secret, store, secure }) {
  return session({
    name: cookieName,
    secret,
    store,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
}

// # Reject cross-site form submissions before they can change a session
// This header requires preflight for cross-origin scripts. No cross-origin access is enabled.
export function sameOriginWrites(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const site = req.get('Sec-Fetch-Site')
  if (req.get('X-PulseWatch-Request') !== '1' || (site && site !== 'same-origin')) {
    return res
      .status(403)
      .json({ error: { code: 'FORBIDDEN', message: 'Request origin rejected.' } })
  }
  next()
}

// # Rotate the session ID and persist it before returning a successful response
export async function startSession(req, user) {
  await promisify(req.session.regenerate).call(req.session)
  req.session.userId = user.id
  req.session.version = user.sessionVersion
  await promisify(req.session.save).call(req.session)
}

export async function endSession(req, res) {
  await promisify(req.session.destroy).call(req.session)
  res.clearCookie(cookieName, { path: '/', httpOnly: true, sameSite: 'lax' })
}

// # Revoke stale sessions both during authentication and after a conflicting write
export async function rejectSession(req, res) {
  if (req.session.userId) await endSession(req, res)
  res.status(401).json({ error: { code: 'SIGN_IN_REQUIRED', message: 'Please sign in again.' } })
}

// # Use the authenticated account ID, never a user ID supplied by a form
export function requireUser(users) {
  return async (req, res, next) => {
    const { userId, version } = req.session
    const user = userId && (await users.findById(userId))
    if (!user || version !== user.sessionVersion) return rejectSession(req, res)
    req.user = user
    next()
  }
}
