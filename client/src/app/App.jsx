import { ConnectionCheck } from '../features/health/ConnectionCheck.jsx'

// # Application shell and connection overview
export function App() {
  return (
    <main>
      <header>
        <img src="/pulse.svg" width="36" height="36" alt="" />
        PulseWatch
      </header>
      <ConnectionCheck />
    </main>
  )
}
