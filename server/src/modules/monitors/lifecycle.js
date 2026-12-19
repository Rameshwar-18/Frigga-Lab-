import { initialState, transition } from '../../monitoring/incident.mjs'

// # A new monitor is due immediately, with no assumed success or failure
export function newMonitor(ownerId, fields, now) {
  return { ...fields, ownerId, enabled: true, state: initialState, nextCheckAt: now }
}

// # Renaming must not postpone a check. Repeated pause/resume requests are safe.
export function monitorChanges(current, fields, now, archive = false) {
  const changes = { ...fields }
  if (archive) {
    changes.archivedAt = now
    changes.enabled = false
  }
  const enabled = changes.enabled ?? current.enabled
  const toggled = enabled !== current.enabled
  if (toggled) {
    const event = enabled ? 'resume' : 'pause'
    changes.state = transition(current.state, event, now.getTime()).state
    if (enabled) changes.lastCheck = null
  }
  if (!enabled) changes.nextCheckAt = null
  else if (toggled || (fields.intervalSec && fields.intervalSec !== current.intervalSec)) {
    changes.nextCheckAt = now
  }
  return changes
}
