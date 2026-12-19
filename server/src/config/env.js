import { z } from 'zod'

// # Validate server settings without echoing credentials
const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SESSION_SECRET: z.string().default(''),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  TRUST_PROXY: z.enum(['0', '1']).default('0'),
  PROBE_TARGETS: z.string().trim().default('[]'),
  MONGODB_URI: z
    .string()
    .trim()
    .default('')
    .refine(
      (uri) => !uri || /^mongodb(?:\+srv)?:\/\/[^\s<>]+$/.test(uri),
      'Set MONGODB_URI to a MongoDB connection string or leave it empty.',
    ),
})

export function readConfig(env) {
  const config = schema.parse(env)
  // # Keep the database-free health demo local. A production API with no
  // database would appear alive while every account request failed.
  if (config.NODE_ENV === 'production' && !config.MONGODB_URI)
    throw new Error('Production requires MONGODB_URI.')
  // # Never start with a predictable fallback signing key
  if (config.MONGODB_URI && config.SESSION_SECRET.trim().length < 32) {
    throw new Error('Set SESSION_SECRET to a random key of at least 32 characters in server/.env.')
  }
  return config
}
