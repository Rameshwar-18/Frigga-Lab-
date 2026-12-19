import { Schema } from 'mongoose'

// # A check stores timing and a safe error category, never URLs or response bodies.
export const resultFields = {
  scheduledAt: { type: Date, required: true },
  checkedAt: { type: Date, required: true },
  outcome: { type: String, enum: ['success', 'failure', 'missed'], required: true },
  httpStatus: { type: Number, default: null },
  latencyMs: { type: Number, min: 0, default: null },
  errorCode: { type: String, default: null },
}

const checkSchema = new Schema(
  {
    monitorId: { type: Schema.Types.ObjectId, ref: 'Monitor', required: true },
    ...resultFields,
  },
  { versionKey: false },
)

// # Keep one result per scheduled slot and expire raw history after seven days.
checkSchema.index({ monitorId: 1, scheduledAt: 1 }, { unique: true })
checkSchema.index({ monitorId: 1, checkedAt: -1 })
checkSchema.index({ checkedAt: 1 }, { expireAfterSeconds: 7 * 86400 })

export async function createCheckModel(database) {
  const Check = database.model('Check', checkSchema)
  await Check.init()
  return Check
}
