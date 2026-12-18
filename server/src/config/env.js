import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
})

export function readConfig(env) {
  return schema.parse(env)
}
