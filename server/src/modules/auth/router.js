import { randomBytes } from 'node:crypto'
import argon2 from 'argon2'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { endSession, rejectSession, requireUser, startSession } from '../../middleware/session.js'
import { validate } from '../../middleware/validate.js'
import { loginBody, passwordBody, profileBody, registerBody } from './validation.js'

// # Use Argon2id with its own random salt for each password
function hashPassword(value) {
  return argon2.hash(value, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  })
}

// # Whitelist browser-visible fields even when the database returned a hash
function profile({ id, name, email, createdAt }) {
  return { user: { id, name, email, createdAt } }
}

export function authRouter(users) {
  const router = Router()
  const signedIn = requireUser(users)
  const limitAttempts = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in 15 minutes.' },
    },
  })
  // Unknown emails still incur password verification work.
  const dummyHash = hashPassword(randomBytes(32))

  // # Register and sign in with a fresh session
  router.post('/register', limitAttempts, validate(registerBody), async (req, res) => {
    const { name, email, password } = req.body
    const passwordHash = await hashPassword(password)
    let user
    try {
      user = await users.create({ name, email, passwordHash })
    } catch (error) {
      // The unique index handles concurrent registrations for the same address.
      if (error.code !== 11000) throw error
      return res.status(409).json({
        error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists.' },
      })
    }
    await startSession(req, user)
    res.status(201).json(profile(user))
  })

  router.post('/login', limitAttempts, validate(loginBody), async (req, res) => {
    const { email, password } = req.body
    const user = await users.findByEmail(email)
    const matches = await argon2.verify(user?.passwordHash ?? (await dummyHash), password)
    if (!user || !matches) {
      return res.status(401).json({
        error: { code: 'INVALID_LOGIN', message: 'Incorrect email or password.' },
      })
    }
    await startSession(req, user)
    res.json(profile(user))
  })

  // # Restore a session or sign out on this device
  router.get('/me', signedIn, (req, res) => res.json(profile(req.user)))
  router.post('/logout', async (req, res) => {
    await endSession(req, res)
    res.status(204).end()
  })

  // # Change only the signed-in user's profile
  router.patch('/me', signedIn, validate(profileBody), async (req, res) => {
    const updated = await users.updateName(req.user.id, req.session.version, req.body.name)
    if (!updated) return rejectSession(req, res)
    res.json(profile(updated))
  })

  // # Recheck the current password and invalidate all older sessions
  router.patch('/password', signedIn, limitAttempts, validate(passwordBody), async (req, res) => {
    const { currentPassword, newPassword } = req.body
    const user = await users.findByEmail(req.user.email)
    if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) {
      return res.status(400).json({
        error: { code: 'INVALID_PASSWORD', message: 'Current password is incorrect.' },
      })
    }
    const updated = await users.changePassword(
      req.user.id,
      req.session.version,
      await hashPassword(newPassword),
    )
    if (!updated) return rejectSession(req, res)
    await startSession(req, updated)
    res.json(profile(updated))
  })
  return router
}
