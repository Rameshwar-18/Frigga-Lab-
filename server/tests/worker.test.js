import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { completedCheck } from '../src/monitoring/schedule.js'
import { runWorker, runCheck } from '../src/monitoring/runner.js'
import { displayStatus } from '../src/modules/monitors/router.js'

// # A fixed clock makes several minutes of scheduled checks deterministic
function monitor() {
  return {
    _id: 'monitor',
    enabled: true,
    intervalSec: 60,
    nextCheckAt: new Date(0),
    state: { status: 'pending' },
    targetId: 'demo',
  }
}
const at = (seconds) => new Date(seconds * 1000)
function record(job, seconds, outcome) {
  return { ...job, ...completedCheck(job, at(seconds), at(seconds + 1), { outcome }) }
}
test('two failures confirm downtime and one success restores availability', () => {
  let job = record(monitor(), 1, 'failure')
  assert.equal(job.state.status, 'suspect')
  assert.equal(job.state.firstFailureAt, 2000)
  job = record(job, 63, 'failure')
  assert.equal(job.state.status, 'down')
  assert.deepEqual(job.nextCheckAt, at(120))
  job = record(job, 121, 'missed')
  assert.equal(job.state.status, 'down')
  assert.equal(displayStatus(job, at(123)), 'unknown')
  job = record(job, 180, 'success')
  assert.equal(displayStatus(job, at(182)), 'up')
  assert.equal(displayStatus(job, at(307)), 'stale')
  assert.equal(displayStatus({ ...job, enabled: false }, at(307)), 'paused')
})

test('skip downtime gaps without creating samples or confirming a false outage', () => {
  const first = record(monitor(), 0, 'failure')
  const restarted = record(first, 307, 'failure')
  assert.equal(restarted.state.status, 'suspect')
  assert.deepEqual(restarted.lastCheck.scheduledAt, at(300))
  assert.deepEqual(restarted.nextCheckAt, at(360))
  const slow = completedCheck({ ...monitor(), intervalSec: 300 }, at(299), at(302), {
    outcome: 'success',
  })
  assert.deepEqual(slow.nextCheckAt, at(600))
})

test('unconfigured targets and broken probes count as missing observations', async () => {
  const results = []
  const deps = {
    targets: new Map(),
    store: { finish: (_job, _start, _end, r) => results.push(r) },
    now: () => at(0),
    probe: async () => {
      throw Error('unexpected')
    },
  }
  await runCheck(monitor(), deps)
  deps.targets.set('demo', {})
  await runCheck(monitor(), deps)
  assert.deepEqual(results, [
    { outcome: 'missed', errorCode: 'BLOCKED' },
    { outcome: 'missed', errorCode: 'INTERNAL' },
  ])
})

test('worker recovers from a claim failure, limits concurrency and drains outstanding work', async () => {
  const controller = new AbortController()
  let claims = 0,
    active = 0,
    peak = 0,
    writes = 0,
    errors = 0
  const store = {
    claim: async () => {
      claims++
      if (claims === 1) throw Error('offline')
      if (claims > 7) {
        controller.abort()
        return null
      }
      return monitor()
    },
    finish: async () => {
      await setImmediate()
      writes++
    },
  }
  await runWorker({
    store,
    targets: new Map([['demo', {}]]),
    signal: controller.signal,
    pollMs: 1,
    concurrency: 2,
    onError: () => errors++,
    probe: async () => {
      active++
      peak = Math.max(active, peak)
      await setImmediate()
      active--
      return { outcome: 'success' }
    },
  })
  assert.equal(peak, 2)
  assert.equal(errors, 1)
  assert.equal(writes, 6)
})
