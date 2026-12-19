import { transition } from './incident.mjs'

// # Select only the latest due slot after downtime. Never replay an entire backlog.
export function dueSlot(job, startedAt) {
  const period = job.intervalSec * 1000
  const first = job.nextCheckAt.getTime()
  const skipped = Math.floor((startedAt.getTime() - first) / period)
  return new Date(first + Math.max(0, skipped) * period)
}

// # A gap interrupts an unconfirmed failure streak. Keep confirmed outages open
// until an observed success, even if the worker was stopped for a while.
export function completedCheck(job, startedAt, checkedAt, result) {
  const period = job.intervalSec * 1000
  const scheduledAt = dueSlot(job, startedAt)
  const at = checkedAt.getTime()
  const lastSlot = job.lastCheck?.scheduledAt
  const gap = scheduledAt > job.nextCheckAt || (lastSlot && scheduledAt - lastSlot > period)
  const previous = gap ? transition(job.state, 'missed', at).state : job.state
  const { state, incident } = transition(previous, result.outcome, at)
  const slots = Math.max(1, Math.floor((at - scheduledAt) / period) + 1)
  const nextCheckAt = new Date(scheduledAt.getTime() + slots * period)
  const lastCheck = { scheduledAt, checkedAt, ...result }
  return { state, nextCheckAt, lastCheck, incident }
}
