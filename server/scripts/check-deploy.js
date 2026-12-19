import { access } from 'node:fs/promises'
import { readConfig } from '../src/config/env.js'
import { readTargets } from '../src/config/targets.js'
import { createMailer } from '../src/modules/alerts/mail.js'

// # Check the release artifact and runtime settings without opening a database,
// probing targets or sending email. Do not print environment values.
async function checkRelease() {
  if (process.env.NODE_ENV !== 'production') throw new Error('Set NODE_ENV=production.')
  const config = readConfig(process.env)
  const targets = readTargets(config)
  const send = createMailer(process.env)
  // # The built-in listener speaks HTTP. Account routes require HTTPS in production.
  if (config.TRUST_PROXY !== '1')
    throw new Error('Configure one trusted HTTPS proxy before setting TRUST_PROXY=1.')
  try {
    await access(new URL('../../client/dist/index.html', import.meta.url))
  } catch {
    throw new Error('Missing client build. Run npm run build first.')
  }
  console.log('Production settings and client build found.')
  console.log('Approved targets:', targets.length, '| Mail:', send ? 'SMTP' : 'preview')
}

checkRelease().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
