import { useEffect, useState } from 'react'
import { apiRequest, errorMessage } from '../../app/api.js'

// # Fetch the catalog and owned records as one view. Discard results after sign-out.
export function useMonitors(onUser) {
  const [data, setData] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [refreshFailed, setRefreshFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.all([apiRequest('targets', options), apiRequest('monitors', options)])
      .then(([catalog, list]) => {
        if (!controller.signal.aborted) setData({ ...catalog, ...list })
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        if (error.code === 'SIGN_IN_REQUIRED') onUser(null)
        else setProblem(errorMessage(error))
      })
    return () => controller.abort()
  }, [attempt, onUser])

  // # Poll saved results only while this page is visible. The worker runs
  // separately, so closing a tab never cancels a scheduled check.
  const ready = Boolean(data)
  useEffect(() => {
    if (!ready || busy) return
    const controller = new AbortController()
    const { signal } = controller
    let pending = false
    async function refresh() {
      if (document.hidden || pending) return
      pending = true
      try {
        const { monitors } = await apiRequest('monitors', { signal })
        if (signal.aborted) return
        setData((current) => current && { ...current, monitors })
        setRefreshFailed(false)
      } catch (error) {
        if (signal.aborted) return
        if (error.code === 'SIGN_IN_REQUIRED') onUser(null)
        else setRefreshFailed(true)
      } finally {
        pending = false
      }
    }
    const timer = setInterval(refresh, 15000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [ready, busy, onUser])

  function reload() {
    setRefreshFailed(false)
    setProblem('')
    setData(null)
    setAttempt((count) => count + 1)
  }

  // # Wait for the saved version before replacing a row or hiding an archive
  async function save(monitor, body, message) {
    const method = !monitor ? 'POST' : body ? 'PATCH' : 'DELETE'
    const path = monitor ? 'monitors/' + monitor.id : 'monitors'
    setBusy(true)
    setFeedback(null)
    try {
      const result = await apiRequest(path, { method, body, revision: monitor?.revision })
      setData(({ targets, monitors }) => {
        if (method === 'POST') return { targets, monitors: [result.monitor, ...monitors] }
        const rows =
          method === 'DELETE'
            ? monitors.filter((row) => row.id !== monitor.id)
            : monitors.map((row) => (row.id === monitor.id ? { ...row, ...result.monitor } : row))
        return { targets, monitors: rows }
      })
      setFeedback({ message })
      return true
    } catch (error) {
      if (error.code === 'SIGN_IN_REQUIRED') onUser(null)
      else if (['STALE_MONITOR', 'NOT_FOUND', 'DUPLICATE_TARGET'].includes(error.code)) {
        reload()
        setFeedback({
          error: true,
          message: 'The monitor list changed. Review the refreshed list and try again.',
        })
      } else {
        const field = Object.values(error.fields ?? {})[0]
        setFeedback({ error: true, message: field || errorMessage(error) })
      }
      return false
    } finally {
      setBusy(false)
    }
  }
  return { data, problem, reload, busy, feedback, setFeedback, save, refreshFailed }
}
