import { createHmac, randomInt } from 'node:crypto'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { validate } from '../../middleware/validate.js'
import { messageFor } from './mail.js'

const confirmBody = z.strictObject({ code: z.string().regex(/^\d{6}$/) })
const preference = z.strictObject({ enabled: z.boolean() })
const empty = z.strictObject({})
const fail = (res, status, code, message) => res.status(status).json({ error: { code, message } })

// # Show only public message fields. SMTP details and retry leases stay on the server.
function view(row) {
  const { monitorId, event, occurredAt, readAt, deliveryState, monitorName, reason } = row
  return {
    id: String(row._id),
    monitorId,
    event,
    occurredAt,
    readAt,
    deliveryState,
    monitorName,
    reason,
    ...messageFor(row),
  }
}

export function alertRouter({ Alert, User, send }, secret) {
  const router = Router()
  const limit = rateLimit({
    windowMs: 15 * 60000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many verification requests. Try again in 15 minutes.',
      },
    },
  })
  const digest = (id, code) =>
    createHmac('sha256', secret)
      .update(id + ':' + code)
      .digest('hex')

  router.get('/', async (req, res) => {
    const recipientId = req.user.id
    const rows = await Alert.find({ recipientId })
      .sort({ occurredAt: -1, _id: -1 })
      .limit(30)
      .lean()
    res.json({
      mode: send ? 'smtp' : 'preview',
      // # A clearly labeled sample lets a new account inspect the email format.
      sample: !send
        ? messageFor({
            monitorName: 'Example API',
            event: 'opened',
            reason: 'HTTP 503',
            startedAt: new Date('2026-01-01T10:00:00Z'),
            occurredAt: new Date('2026-01-01T10:01:00Z'),
          })
        : undefined,
      verified: Boolean(req.user.emailVerifiedAt),
      enabled: Boolean(req.user.emailEnabledAt),
      awaitingCode: Boolean(req.user.codeExpiresAt > Date.now() && req.user.codeAttempts < 5),
      notifications: rows.map(view),
      unread: await Alert.countDocuments({ recipientId, readAt: null }),
    })
  })

  router.patch('/read', validate(empty), async (req, res) => {
    await Alert.updateMany(
      { recipientId: req.user.id, readAt: null },
      { $set: { readAt: new Date() } },
    )
    res.status(204).end()
  })

  // # Verification never accepts an arbitrary recipient or any user-supplied message.
  router.post('/code', limit, validate(empty), async (req, res) => {
    if (!send) return fail(res, 409, 'PREVIEW', 'Email delivery is in preview mode.')
    const code = String(randomInt(100000, 1000000))
    const codeDigest = digest(req.user.id, code)
    const saved = await User.updateOne(
      {
        _id: req.user.id,
        emailVerifiedAt: null,
        $or: [
          { codeRequestedAt: null },
          { codeRequestedAt: { $lte: new Date(Date.now() - 60000) } },
        ],
      },
      {
        $set: {
          codeDigest,
          codeAttempts: 0,
          codeRequestedAt: new Date(),
          codeExpiresAt: new Date(Date.now() + 600000),
        },
      },
    )
    if (!saved.matchedCount)
      return fail(res, 429, 'WAIT', 'Wait one minute before requesting another code.')
    try {
      await send(req.user.email, {
        subject: 'Verify your PulseWatch email alerts',
        text:
          'Your PulseWatch verification code is ' +
          code +
          '. It expires in 10 minutes. If you did not request this, ignore this message.',
      })
    } catch {
      await User.updateOne(
        { _id: req.user.id, codeDigest },
        { $unset: { codeDigest: 1, codeExpiresAt: 1 } },
      )
      return fail(
        res,
        503,
        'MAIL_UNAVAILABLE',
        'Could not send a verification code. Try again later.',
      )
    }
    res.status(204).end()
  })

  // # Consume the code atomically. Five guesses or ten minutes invalidate it.
  router.post('/confirm', validate(confirmBody), async (req, res) => {
    if (!send) return fail(res, 409, 'PREVIEW', 'Email delivery is in preview mode.')
    const now = new Date()
    const pending = {
      _id: req.user.id,
      emailVerifiedAt: null,
      codeExpiresAt: { $gt: now },
      codeAttempts: { $lt: 5 },
    }
    const codeDigest = digest(req.user.id, req.body.code)
    // # Reserve a guess before comparing, so simultaneous requests share the same limit.
    const attempt = await User.findOneAndUpdate(
      pending,
      { $inc: { codeAttempts: 1 } },
      { returnDocument: 'after' },
    ).select('+codeDigest')
    const saved =
      attempt?.codeDigest === codeDigest &&
      (await User.updateOne(
        { _id: req.user.id, codeDigest, emailVerifiedAt: null, codeExpiresAt: { $gt: new Date() } },
        {
          $set: { emailVerifiedAt: now, emailEnabledAt: now },
          $unset: { codeDigest: 1, codeExpiresAt: 1, codeAttempts: 1 },
        },
      ))
    if (!saved?.matchedCount) {
      return fail(
        res,
        400,
        'INVALID_CODE',
        'Code invalid or expired. Request a new code after five attempts.',
      )
    }
    res.status(204).end()
  })

  router.patch('/email', validate(preference), async (req, res) => {
    const { enabled } = req.body
    if (enabled && (!send || !req.user.emailVerifiedAt))
      return fail(res, 409, 'VERIFY_FIRST', 'Verify your email before enabling alerts.')
    // # Repeating the same opt-in must preserve pending jobs' consent timestamp.
    await User.updateOne(
      {
        _id: req.user.id,
        ...(enabled ? { emailEnabledAt: null, emailVerifiedAt: { $ne: null } } : {}),
      },
      { $set: { emailEnabledAt: enabled ? new Date() : null } },
    )
    res.status(204).end()
  })
  return router
}
