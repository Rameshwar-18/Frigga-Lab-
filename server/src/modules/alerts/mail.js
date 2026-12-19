import nodemailer from 'nodemailer'
import { z } from 'zod'

// # Preview mode is the default. Never fall back to plaintext SMTP.
export function createMailer(env) {
  if (!env.MAIL_MODE || env.MAIL_MODE === 'preview') return null
  const settings = z
    .object({
      MAIL_MODE: z.literal('smtp'),
      SMTP_HOST: z
        .string()
        .trim()
        .min(1)
        .regex(/^[a-z0-9.-]+$/i),
      SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
      SMTP_USER: z.string().trim().min(1),
      SMTP_PASSWORD: z.string().min(1),
      SMTP_FROM: z.email(),
    })
    .safeParse(env)
  if (!settings.success)
    throw new Error('Invalid mail settings. Check MAIL_MODE and SMTP configuration.')
  const {
    SMTP_HOST: host,
    SMTP_PORT: port,
    SMTP_USER: user,
    SMTP_PASSWORD: pass,
    SMTP_FROM: from,
  } = settings.data
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  return smtpSender(transport, from)
}

export function smtpSender(transport, from) {
  return async (to, { subject, text }, id) => {
    const result = await transport.sendMail({
      from,
      to: { address: to, name: '' },
      subject,
      text,
      messageId: id ? '<' + id + '@' + from.split('@')[1] + '>' : undefined,
    })
    if (!result.accepted?.length) throw new Error('Mail was not accepted.')
  }
}

// # The inbox preview and plain-text email use exactly the same message.
export function messageFor(alert) {
  const name = alert.monitorName.replace(/\s+/g, ' ').trim()
  const opened = alert.event === 'opened'
  const subject = '[PulseWatch] ' + name + (opened ? ' is down' : ' recovered')
  const lines = [
    opened ? 'Two consecutive checks failed.' : 'A successful check confirmed recovery.',
    'Monitor: ' + name,
    'First failure: ' + alert.startedAt.toISOString(),
    (opened ? 'Confirmed: ' : 'Recovered: ') + alert.occurredAt.toISOString(),
    'Failure: ' + alert.reason,
  ]
  if (!opened)
    lines.push(
      'Duration: ' +
        Math.max(0, Math.floor((alert.occurredAt - alert.startedAt) / 1000)) +
        ' seconds',
    )
  lines.push('', 'Times are in UTC. Manage email alerts in PulseWatch under Notifications.')
  return { subject, text: lines.join('\n') }
}
