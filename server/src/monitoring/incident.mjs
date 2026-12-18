// # Initial monitor state
export const initialState = Object.freeze({ status: 'pending' })

// The scheduler supplies deduplicated events in order, with UTC timestamps in ms.
// Persist the returned state and apply any incident change together.
export function transition(state, event, at) {
  if (!Number.isSafeInteger(at) || at < 0) {
    throw new TypeError('Expected a timestamp in milliseconds')
  }

  // # Ignore late probes while paused
  const down = state.status === 'down'
  if (state.status === 'paused') {
    if (event === 'resume') return { state: initialState }
    // A probe can finish after monitoring was paused.
    if (['success', 'failure', 'missed', 'pause'].includes(event)) return { state }
    throw new RangeError('Unknown monitor event')
  }

  // # Determine whether to open, resolve or interrupt an incident
  switch (event) {
    case 'failure':
      if (down) return { state }
      if (state.status === 'suspect') {
        return {
          state: { status: 'down' },
          incident: { type: 'opened', startedAt: state.firstFailureAt, detectedAt: at },
        }
      }
      return { state: { status: 'suspect', firstFailureAt: at } }

    case 'missed':
      // A gap breaks a streak, but supplies no evidence of recovery.
      return { state: state.status === 'suspect' ? initialState : state }

    case 'success':
      return down
        ? { state: { status: 'up' }, incident: { type: 'resolved', endedAt: at } }
        : { state: { status: 'up' } }

    case 'pause':
      return down
        ? { state: { status: 'paused' }, incident: { type: 'interrupted', endedAt: at } }
        : { state: { status: 'paused' } }

    case 'resume':
      return { state }

    default:
      throw new RangeError('Unknown monitor event')
  }
}
