import { z } from 'zod'

// # Validate server settings without echoing credentials
const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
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
  return schema.parse(env)
}
