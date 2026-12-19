// # Share the same-origin cookie and write protection across all private requests
export async function apiRequest(
  path,
  { method = 'GET', body, revision, signal, anonymous = false } = {},
) {
  const timeout = AbortSignal.timeout(15000)
  const response = await fetch('/api/v1/' + path, {
    method,
    credentials: anonymous ? 'omit' : 'same-origin',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    headers: {
      'X-PulseWatch-Request': '1',
      ...(revision !== undefined && { 'If-Match': `"${revision}"` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  })

  if (response.status === 204) return null
  const data = await response.json()
  if (!response.ok) throw new ApiError(data.error)
  return data
}

export async function authRequest(path, method, body) {
  const data = await apiRequest('auth/' + path, { method, body })
  return data?.user ?? null
}

class ApiError extends Error {
  constructor({ message, code, fields } = {}) {
    super(message ?? 'Unable to complete this request.')
    this.code = code
    this.fields = fields
  }
}

export function errorMessage(error) {
  return error instanceof ApiError ? error.message : 'Could not reach PulseWatch. Please try again.'
}
