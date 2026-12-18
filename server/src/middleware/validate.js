// # Return field messages without including submitted values
export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      const fields = {}
      for (const issue of result.error.issues) {
        const field = issue.path[0]
        if (field && !fields[field]) fields[field] = issue.message
      }
      return res.status(400).json({
        error: { code: 'INVALID_INPUT', message: 'Check the submitted details.', fields },
      })
    }
    req.body = result.data
    next()
  }
}
