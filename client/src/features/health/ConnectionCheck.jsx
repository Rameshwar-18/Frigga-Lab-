import { useEffect, useState } from 'react'

// # Check both services through Express
const endpoint = '/api/v1/health/ready'
const titles = {
  checking: 'Checking services…',
  connected: 'API and database connected',
  unconfigured: 'API connected',
  unavailable: 'Database unavailable',
  offline: 'API unavailable',
}
const messages = {
  checking: 'Waiting for PulseWatch to respond.',
  connected: 'MongoDB responded to the latest ping.',
  unconfigured: 'Set MONGODB_URI and SESSION_SECRET in server/.env and restart the server.',
  unavailable: 'The API responded, but the MongoDB check failed.',
  offline: 'Check that the Express server is running, then try again.',
}

async function checkConnection(signal) {
  const response = await fetch(endpoint, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  })
  const data = await response.json()
  if (data.service !== 'pulsewatch-api') return 'offline'
  if (response.ok && data.database === 'connected') return 'connected'
  if (response.status === 503 && ['unconfigured', 'unavailable'].includes(data.database)) {
    return data.database
  }
  return 'offline'
}

// # Share the real service check with the sign-in page and the diagnostics view
export function useHealth() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    checkConnection(controller.signal)
      .catch(() => 'offline')
      .then((status) => {
        if (!controller.signal.aborted) {
          setResult({ status, time: new Date().toLocaleTimeString() })
        }
      })
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setResult(null)
    setAttempt((value) => value + 1)
  }

  const status = result?.status ?? 'checking'
  return { status, result, retry }
}

export function ConnectionCheck() {
  const { status, result, retry } = useHealth()
  return (
    <main className="settings health">
      <title>Service health · PulseWatch</title>
      <div role="status">
        <h1 className={status}>{titles[status]}</h1>
        <p>{messages[status]}</p>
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
      <button className="primary" type="button" disabled={!result} onClick={retry}>
        {status === 'checking' ? 'Checking…' : 'Check again'}
      </button>
    </main>
  )
}
