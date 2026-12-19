import { Schema } from 'mongoose'
import { createUserModel } from '../auth/accounts.js'

// # Each event creates one private inbox entry. The same row tracks email retries.
const schema = new Schema(
  {
    recipientId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    incidentId: { type: Schema.Types.ObjectId, required: true, ref: 'Incident' },
    monitorId: { type: Schema.Types.ObjectId, required: true, ref: 'Monitor' },
    monitorName: { type: String, required: true },
    event: { type: String, enum: ['opened', 'resolved'], required: true },
    startedAt: { type: Date, required: true },
    occurredAt: { type: Date, required: true },
    reason: { type: String, required: true },
    readAt: { type: Date, default: null },
    deliveryState: {
      type: String,
      enum: ['preview', 'off', 'queued', 'sending', 'accepted', 'failed', 'cancelled'],
      required: true,
    },
    consentAt: Date,
    attempts: { type: Number, default: 0 },
    nextAttemptAt: Date,
    leaseToken: String,
  },
  { versionKey: false },
)
schema.index({ incidentId: 1, event: 1, recipientId: 1 }, { unique: true })
schema.index({ recipientId: 1, occurredAt: -1, _id: -1 })
schema.index({ deliveryState: 1, nextAttemptAt: 1 })

export async function createAlerts(database, send) {
  const Alert = database.model('Alert', schema)
  await Alert.init()
  const User = await createUserModel(database)

  // # Run inside the check transaction. No mail leaves the process before commit.
  async function enqueue(monitor, incident, event, session) {
    const recipientId = monitor.ownerId
    const owner =
      send &&
      (await User.findById(recipientId)
        .select('emailEnabledAt emailVerifiedAt')
        .session(session)
        .lean())
    const consentAt = owner?.emailVerifiedAt && owner.emailEnabledAt
    await Alert.create(
      [
        {
          recipientId,
          incidentId: incident._id,
          monitorId: monitor._id,
          monitorName: monitor.name,
          event,
          startedAt: incident.startedAt,
          occurredAt: event === 'opened' ? incident.detectedAt : incident.endedAt,
          reason: incident.reason,
          deliveryState: !send ? 'preview' : consentAt ? 'queued' : 'off',
          consentAt: consentAt || null,
          nextAttemptAt: consentAt ? new Date() : null,
        },
      ],
      { session },
    )
  }
  return { Alert, User, send, enqueue }
}
