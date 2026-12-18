import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from '../src/monitoring/incident.mjs'

// # Replay events at one-minute intervals
function trace(...events) {
  let state = initialState
  const statuses = []
  const incidents = []
  for (const [minute, event] of events.entries()) {
    const result = transition(state, event, minute * 60_000)
    state = result.state
    statuses.push(state.status)
    if (result.incident) incidents.push(result.incident)
  }
  return { statuses, incidents }
}

// # Failure thresholds and recovery
test('a transient failure clears without an incident', () => {
  assert.deepEqual(trace('success', 'failure', 'success'), {
    statuses: ['up', 'suspect', 'up'],
    incidents: [],
  })
})

test('a missed slot breaks a streak and resets the incident start time', () => {
  assert.deepEqual(trace('failure', 'missed', 'failure', 'failure'), {
    statuses: ['suspect', 'pending', 'suspect', 'down'],
    incidents: [{ type: 'opened', startedAt: 120_000, detectedAt: 180_000 }],
  })
})

test('a gap and further failures during an outage do not duplicate or close it', () => {
  assert.deepEqual(trace('failure', 'failure', 'missed', 'failure', 'success', 'success'), {
    statuses: ['suspect', 'down', 'down', 'down', 'up', 'up'],
    incidents: [
      { type: 'opened', startedAt: 0, detectedAt: 60_000 },
      { type: 'resolved', endedAt: 240_000 },
    ],
  })
})

// # Pause and resume behavior
test('pausing interrupts an outage and ignores late results until resumed', () => {
  assert.deepEqual(trace('failure', 'failure', 'pause', 'success', 'resume', 'failure'), {
    statuses: ['suspect', 'down', 'paused', 'paused', 'pending', 'suspect'],
    incidents: [
      { type: 'opened', startedAt: 0, detectedAt: 60_000 },
      { type: 'interrupted', endedAt: 120_000 },
    ],
  })
})

test('a pause clears a pending failure and cannot be undone by late events', () => {
  const result = trace('failure', 'pause', 'failure', 'missed', 'pause', 'resume', 'failure')
  assert.deepEqual(result, {
    statuses: ['suspect', 'paused', 'paused', 'paused', 'paused', 'pending', 'suspect'],
    incidents: [],
  })
})

test('resume on an active monitor cannot erase an open incident', () => {
  const result = trace('failure', 'failure', 'resume', 'success')
  assert.deepEqual(result.statuses, ['suspect', 'down', 'down', 'up'])
  assert.deepEqual(
    result.incidents.map((change) => change.type),
    ['opened', 'resolved'],
  )
})

test('invalid events and timestamps are rejected', () => {
  assert.throws(() => transition(initialState, 'unknown', 0), RangeError)
  assert.throws(() => transition(initialState, 'failure', NaN), TypeError)
})
