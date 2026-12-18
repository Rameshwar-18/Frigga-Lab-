// # Unknown routes
export function notFound(_req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } })
}

// # Report safe errors without leaking request bodies or stack traces
export function handleError(error, _req, res, next) {
  if (res.headersSent) return next(error)
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Invalid JSON body.' } })
  }
  if (error.type === 'entity.too.large') {
    return res
      .status(413)
      .json({ error: { code: 'BODY_TOO_LARGE', message: 'Request body too large.' } })
  }
  console.error('Request failed', error.name)
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' } })
}
