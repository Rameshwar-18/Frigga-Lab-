import { z } from 'zod'

// # Operators configure exact endpoints. Clients select an ID, never a URL.
const target = z.strictObject({
  id: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,63}$/)
    .refine((id) => !id.startsWith('local-')),
  label: z.string().trim().min(1).max(80),
  url: z.string().refine((value) => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash
  }),
})

export function readTargets({ PROBE_TARGETS, NODE_ENV, PORT }) {
  let targets
  try {
    targets = z
      .array(target)
      .max(50)
      .parse(JSON.parse(PROBE_TARGETS || '[]'))
  } catch {
    // Avoid logging a URL, including any query parameters, on startup errors.
    throw new Error('Invalid PROBE_TARGETS. Check the HTTPS endpoint list in server/.env.example.')
  }
  if (new Set(targets.map((item) => item.id)).size !== targets.length) {
    throw new Error('Each PROBE_TARGETS entry needs a unique ID.')
  }

  // # Both production processes must agree on a usable target catalog.
  if (NODE_ENV === 'production' && !targets.length)
    throw new Error('Production requires at least one HTTPS endpoint in PROBE_TARGETS.')

  // # Use the running app's health routes for local development only
  if (NODE_ENV === 'development') {
    const health = `http://127.0.0.1:${PORT}/api/v1/health`
    targets.unshift(
      { id: 'local-api', label: 'PulseWatch API', url: health },
      { id: 'local-database', label: 'Database readiness', url: health + '/ready' },
    )
  }
  return targets
}
