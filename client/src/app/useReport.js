import { useEffect, useState } from 'react'
import { apiRequest, errorMessage } from './api.js'

// # Poll visible pages only. The caller keys the report by its filters to
// clear old rows immediately while the new request is in flight.
export function useReport(path, onUser, { anonymous = false } = {}) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const [loading, setLoading] = useState(true)
  const refresh = () => {
    setLoading(true)
    retry((n) => n + 1)
  }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let busy = false
    async function load() {
      if (busy || document.hidden) return
      busy = true
      try {
        if (!path) {
          setError('Invalid monitor ID.')
          return
        }
        const report = await apiRequest(path, { signal, anonymous })
        if (!signal.aborted) {
          setData(report)
          setError('')
        }
      } catch (err) {
        if (signal.aborted) return
        if (err.code === 'SIGN_IN_REQUIRED') onUser?.(null)
        // # A withdrawn or unreachable public page must not keep showing an old "up" result.
        if (anonymous || err.code === 'NOT_FOUND') setData(null)
        setError(errorMessage(err))
      } finally {
        busy = false
        if (!signal.aborted) setLoading(false)
      }
    }
    load()
    const timer = setInterval(load, 15000)
    document.addEventListener('visibilitychange', load)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [path, onUser, attempt, anonymous])

  return { data, error, loading, refresh }
}
