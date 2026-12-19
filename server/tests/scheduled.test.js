import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import express from 'express'
import request from 'supertest'
import { runBatch, scheduledChecks } from '../src/monitoring/scheduled.js'

// # Use a fake backlog to exercise the per-invocation cap without network calls.
test('scheduled checks finish at most ten jobs and wait for their writes', async () => {
  const saved = new Set()
  let claimed = 0
  const store = {
    claim: async () => ({ id: ++claimed, targetId: 'shop' }),
    finish: async (job, start, end, result) => {
      assert.equal(result.httpStatus, 200)
      saved.add(job.id)
      return true
    },
  }
  const outcome = await runBatch({
    store,
    targets: new Map([['shop', {}]]),
    probe: async () => ({ outcome: 'success', httpStatus: 200 }),
    alerts: { send: null },
  })
  assert.deepEqual(outcome, { checks: 10, mailProcessed: false })
  assert.equal(claimed, 10)
  assert.equal(saved.size, 10)
})

test('scheduler stays disabled for absent, short and reused secrets', async () => {
  const models = { targets: [], secret: randomUUID() }
  for (const secret of [undefined, 'short', models.secret]) {
    const app = express().set('trust proxy', 1)
    app.post('/tick', scheduledChecks(models, {}, secret))
    await request(app)
      .post('/tick')
      .set('X-Forwarded-Proto', 'https')
      .auth(String(secret), { type: 'bearer' })
      .expect(404)
  }
})
