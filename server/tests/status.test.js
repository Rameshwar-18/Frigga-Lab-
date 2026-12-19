import assert from 'node:assert/strict'
import test from 'node:test'
import { summarizeHours } from '../src/modules/status/report.js'

test('empty hours stay unknown and the check percentage weights individual samples', () => {
  const empty = summarizeHours([])
  assert.equal(empty.success24h, null)
  assert.deepEqual(empty.hours, Array(24).fill('unknown'))
  const report = summarizeHours([
    { _id: { age: 23 }, successful: 0, completed: 1 },
    { _id: { age: 1 }, successful: 2, completed: 4 },
    { _id: { age: 0 }, successful: 5, completed: 5 },
  ])
  assert.equal(report.success24h, 70)
  assert.equal(report.hours[0], 'down')
  assert.deepEqual(report.hours.slice(-3), ['unknown', 'mixed', 'up'])
})
