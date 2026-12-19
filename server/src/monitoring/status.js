import { timeoutMs } from './probe.js'

// # Keep the last result visible, but don't present old observations as current.
export function displayStatus(monitor, now = Date.now()) {
  const { enabled, lastCheck, nextCheckAt, intervalSec, state } = monitor
  if (!enabled) return 'paused'
  const reference = lastCheck?.checkedAt ?? nextCheckAt
  if (!reference || now - reference > intervalSec * 2000 + timeoutMs) return 'stale'
  if (lastCheck?.outcome === 'missed') return 'unknown'
  return state.status
}
