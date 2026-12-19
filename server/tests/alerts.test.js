import assert from 'node:assert/strict'
import test from 'node:test'
import { createMailer, messageFor, smtpSender } from '../src/modules/alerts/mail.js'

test('mail defaults to preview and rejects incomplete SMTP without echoing credentials', () => {
  assert.equal(createMailer({}), null)
  assert.equal(createMailer({ MAIL_MODE: 'preview', SMTP_HOST: 'unused' }), null)
  const settings = {
    MAIL_MODE: 'smtp',
    SMTP_HOST: 'smtp.example.com',
    SMTP_USER: 'test',
    SMTP_PASSWORD: 'private-test-value',
    SMTP_FROM: 'test@example.com',
  }
  assert.equal(typeof createMailer(settings), 'function')
  for (const invalid of [
    { MAIL_MODE: 'typo' },
    { SMTP_HOST: '' },
    { SMTP_PORT: '70000' },
    { SMTP_USER: '' },
    { SMTP_PASSWORD: '' },
    { SMTP_FROM: 'invalid' },
  ]) {
    assert.throws(() => createMailer({ ...settings, ...invalid }), {
      message: 'Invalid mail settings. Check MAIL_MODE and SMTP configuration.',
    })
  }
})

test('monitor names stay on one line and recovery shows the full downtime', () => {
  const job = {
    monitorName: 'Shop\r\nDemo',
    startedAt: new Date(0),
    occurredAt: new Date(123000),
    event: 'resolved',
    reason: 'Timeout',
  }
  const { subject, text } = messageFor(job)
  assert.equal(subject, '[PulseWatch] Shop Demo recovered')
  assert.match(text, /Duration: 123 seconds/)
  assert.match(text, /Failure: Timeout/)
})

test('SMTP refusal never counts as acceptance and retries reuse the message ID', async () => {
  const messages = []
  const send = smtpSender(
    {
      sendMail: async (message) => {
        messages.push(message)
        return { accepted: [] }
      },
    },
    'test@example.com',
  )
  for (let i = 0; i < 2; i++)
    await assert.rejects(send('test@example.com', { subject: 'Test', text: 'Body' }, '123'))
  assert.equal(messages[0].messageId, '<123@example.com>')
  assert.equal(messages[0].messageId, messages[1].messageId)
})
