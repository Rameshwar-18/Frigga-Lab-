import { useEffect, useState } from 'react'

const endpoint = '/api/v1/health'

async function checkConnection(signal) {
  const response = await fetch(endpoint, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  })
  if (!response.ok) return false
  const data = await response.json()
  return data.service === 'pulsewatch-api' && data.status === 'ok'
}

export function ConnectionCheck() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    checkConnection(controller.signal)
      .catch(() => false)
      .then((connected) => {
        if (!controller.signal.aborted) {
          setResult({ connected, time: new Date().toLocaleTimeString() })
        }
      })
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setResult(null)
    setAttempt((value) => value + 1)
  }

  const status = !result ? 'checking' : result.connected ? 'online' : 'offline'
  const titles = {
    checking: 'Checking API…',
    online: 'API connected',
    offline: 'API unavailable',
  }

  return (
    <section>
      <div role="status">
        <h1 className={status}>{titles[status]}</h1>
        <p>
          {status === 'offline'
            ? 'Check that the Express server is running, then try again.'
            : 'This check covers the PulseWatch API only.'}
        </p>
      </div>
      <dl>
        <div>
          <dt>Endpoint</dt>
          <dd>
            <code>GET {endpoint}</code>
          </dd>
        </div>
        <div>
          <dt>Last attempt</dt>
          <dd>{result?.time ?? 'In progress'}</dd>
        </div>
      </dl>
      <button type="button" disabled={!result} onClick={retry}>
        {status === 'checking' ? 'Checking…' : 'Check again'}
      </button>
    </section>
  )
}
