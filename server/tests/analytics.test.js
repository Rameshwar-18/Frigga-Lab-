import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze } from '../src/monitoring/analytics.js'

// # Fixed completion times make the boundary and weighting tests repeatable.
const now = Date.UTC(2026, 11, 19, 12)
const sample = (minutes, outcome, latencyMs = null) => ({
  checkedAt: new Date(now - minutes * 60000),
  outcome,
  latencyMs,
})
const day = (checks) => analyze(checks, '24h', 60, now)

test('timeouts count as failures, missed checks are excluded and HTTP errors do not skew latency', () => {
  const data = day([
    sample(4, 'success', 0),
    sample(3, 'failure', 800),
    sample(2, 'failure'),
    sample(1, 'missed'),
  ])
  assert.equal(data.successRate, 33.33)
  assert.equal(data.averageMs, 0)
  assert.equal(data.p95Ms, 0)
  assert.equal(data.missed, 1)
  assert.equal(data.buckets.at(-1).failure, 2)
})

test('empty windows, missed-only windows and all-failure windows are distinct', () => {
  for (const checks of [[], [sample(1, 'missed')]]) {
    const data = day(checks)
    assert.equal(data.successRate, null)
    assert.equal(data.p95Ms, null)
    assert.ok(data.buckets.every((b) => b.averageMs === null))
  }
  const failed = day([sample(1, 'failure', 120)])
  assert.equal(failed.successRate, 0)
  assert.equal(failed.averageMs, null)
})

test('unequal bucket sizes do not bias averages or nearest-rank p95', () => {
  const checks = Array.from({ length: 20 }, (_, i) => sample(i + 1, 'success', (i + 1) * 10))
  const data = day(checks)
  assert.equal(data.averageMs, 105)
  assert.equal(data.p95Ms, 190)
  assert.equal(data.buckets.at(-1).success, 14)
  assert.equal(data.buckets.at(-2).success, 6)
  assert.equal(data.buckets.at(-1).averageMs, 75)
  assert.equal(data.buckets.at(-2).averageMs, 175)
})

test('window edges count once and preserve gaps between successful observations', () => {
  const data = day([
    sample(1440, 'failure'),
    sample(1439, 'success', 1),
    sample(15, 'failure'),
    sample(0, 'success', 3),
    sample(-1, 'failure'),
  ])
  assert.equal(data.buckets.length, 96)
  assert.equal(data.buckets[0].averageMs, 1)
  assert.equal(data.buckets[1].averageMs, null)
  assert.equal(data.buckets.at(-2).failure, 1)
  assert.equal(data.buckets.at(-1).averageMs, 3)
  assert.equal(data.successRate, 66.67)
})

test('an hour follows the monitor cadence and the weekly series has two-hour buckets', () => {
  for (const [range, interval, length] of [
    ['1h', 60, 60],
    ['1h', 300, 12],
    ['7d', 60, 84],
  ]) {
    const data = analyze([sample(60, 'success', 99)], range, interval, now)
    assert.equal(data.buckets.length, length)
    assert.equal(data.success, range === '7d' ? 1 : 0)
    assert.equal(data.start + length * data.bucketMs, now)
  }
})
