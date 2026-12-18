import { z } from 'zod'

// # Normalize account identifiers, but preserve every character in passwords
const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'))
const name = z.string().trim().min(1, 'Enter your name.').max(80, 'Use 80 characters or fewer.')
const password = z.string().min(1, 'Enter your password.').max(128, 'Use at most 128 characters.')
const newPassword = password
  .min(15, 'Use at least 15 characters.')
  .refine((value) => value.trim().length > 0, 'Use more than spaces for your password.')

export const registerBody = z.strictObject({ name, email, password: newPassword })
export const loginBody = z.strictObject({ email, password })
export const profileBody = z.strictObject({ name })
export const passwordBody = z
  .strictObject({ currentPassword: password, newPassword })
  .refine((values) => values.currentPassword !== values.newPassword, {
    path: ['newPassword'],
    message: 'Choose a different password.',
  })
