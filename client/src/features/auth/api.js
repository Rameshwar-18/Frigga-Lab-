// # The browser manages the HttpOnly cookie. Only profile data reaches React.
export async function authRequest(path, method = 'GET', body) {
  const response = await fetch('/api/v1/auth/' + path, {
    method,
    credentials: 'same-origin',
    signal: AbortSignal.timeout(15000),
    headers: {
      'X-PulseWatch-Request': '1',
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  })

  if (response.status === 204) return null
  const data = await response.json()
  if (!response.ok) throw new AccountError(data.error)
  return data.user
}

export class AccountError extends Error {
  constructor({ message, code, fields } = {}) {
    super(message ?? 'Unable to complete this request.')
    this.code = code
    this.fields = fields
  }
}

export function errorMessage(error) {
  return error instanceof AccountError
    ? error.message
    : 'Could not reach PulseWatch. Please try again.'
}
