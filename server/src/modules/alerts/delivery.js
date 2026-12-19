import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { messageFor } from './mail.js'

const delays = [30000, 120000, 600000]
const leaseMs = 90000

// # An expired sending lease can be reclaimed after a crash. Only its current
// owner may record the result. SMTP acceptance does not prove inbox delivery.
export async function deliverNext({ Alert, User, send }, now = new Date()) {
  if (!send) return false
  const leaseToken = randomUUID()
  const job = await Alert.findOneAndUpdate(
    {
      deliveryState: { $in: ['queued', 'sending'] },
      nextAttemptAt: { $lte: now },
    },
    { $set: { leaseToken, deliveryState: 'sending', nextAttemptAt: new Date(+now + leaseMs) } },
    { sort: { nextAttemptAt: 1, _id: 1 }, returnDocument: 'after' },
  ).lean()
  if (!job) return false
  const owned = { _id: job._id, leaseToken }
  async function finish(deliveryState, nextAttemptAt = null) {
    await Alert.updateOne(owned, {
      $set: { deliveryState, nextAttemptAt },
      $unset: { leaseToken: 1 },
    })
    return true
  }

  // # Keep recovery behind an opening that is still sending or waiting to retry.
  if (
    job.event === 'resolved' &&
    (await Alert.exists({
      incidentId: job.incidentId,
      event: 'opened',
      deliveryState: { $in: ['queued', 'sending'] },
    }))
  ) {
    return finish('queued', new Date(+now + 5000))
  }
  // # Changing the preference cancels old jobs, even after opting back in.
  const user = await User.findOne({
    _id: job.recipientId,
    emailVerifiedAt: { $ne: null },
    emailEnabledAt: job.consentAt,
  })
    .select('email')
    .lean()
  if (!user || !job.consentAt) return finish('cancelled')
  if (job.attempts > delays.length) return finish('failed')
  const claim = await Alert.updateOne(
    { ...owned, nextAttemptAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
  )
  if (!claim.matchedCount) return true
  try {
    await send(user.email, messageFor(job), String(job._id))
  } catch (error) {
    const delay = delays[job.attempts]
    if (!delay || error.responseCode >= 500 || error.code === 'EAUTH') return finish('failed')
    return finish('queued', new Date(+now + delay))
  }
  return finish('accepted')
}

// # Mail latency must never postpone scheduled endpoint checks.
export async function runDelivery(alerts, signal) {
  if (!alerts.send) return
  while (!signal.aborted) {
    try {
      if (await deliverNext(alerts)) continue
    } catch {
      console.error('Notification queue unavailable. Retrying.')
    }
    try {
      await sleep(5000, undefined, { signal })
    } catch (error) {
      if (error.name !== 'AbortError') throw error
    }
  }
}
