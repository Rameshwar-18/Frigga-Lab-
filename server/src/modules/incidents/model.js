import { Schema } from 'mongoose'

// # Keep outage history after the seven-day check records expire.
const schema = new Schema(
  {
    monitorId: { type: Schema.Types.ObjectId, ref: 'Monitor', required: true },
    startedAt: { type: Date, required: true },
    detectedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    outcome: { type: String, enum: ['open', 'resolved', 'interrupted'], required: true },
    reason: { type: String, required: true },
    interruptedBy: { type: String, enum: ['pause', 'archive'], default: null },
  },
  { versionKey: false },
)

// # Two workers cannot leave two open incidents for the same monitor.
schema.index({ monitorId: 1 }, { unique: true, partialFilterExpression: { outcome: 'open' } })
schema.index({ monitorId: 1, startedAt: -1, _id: -1 })

export async function createIncidentModel(database) {
  const Incident = database.model('Incident', schema)
  await Incident.init()
  return Incident
}

// # Only persist the confirming probe's public error category or HTTP status.
export function failureReason(check) {
  if (Number.isInteger(check.httpStatus)) return 'HTTP ' + check.httpStatus
  const reasons = {
    TIMEOUT: 'Timeout',
    DNS: 'DNS failure',
    TLS: 'TLS failure',
    NETWORK: 'Network error',
    INVALID_RESPONSE: 'Invalid response',
  }
  return Object.hasOwn(reasons, check.errorCode) ? reasons[check.errorCode] : 'Check failed'
}

export async function recordTransition(Incident, monitorId, event, check, session) {
  if (!event) return
  if (event.type === 'opened') {
    const [opened] = await Incident.create(
      [
        {
          monitorId,
          startedAt: event.startedAt,
          detectedAt: event.detectedAt,
          outcome: 'open',
          reason: failureReason(check),
        },
      ],
      { session },
    )
    return opened
  } else if (event.type === 'resolved') {
    return closeIncident(Incident, monitorId, new Date(event.endedAt), session)
  }
}

// # Closing only an open row makes repeated pauses safe. A stop is never a recovery.
export function closeIncident(Incident, monitorId, endedAt, session, interruptedBy = null) {
  return Incident.findOneAndUpdate(
    { monitorId, outcome: 'open' },
    { $set: { outcome: interruptedBy ? 'interrupted' : 'resolved', endedAt, interruptedBy } },
    { session, runValidators: true, returnDocument: 'after' },
  )
}
