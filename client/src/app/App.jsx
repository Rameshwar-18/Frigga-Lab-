import { IncidentsPage } from '../features/incidents/IncidentsPage.jsx'
import { NotificationsPage } from '../features/notifications/NotificationsPage.jsx'
import { useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useMatch } from 'react-router-dom'
import { PublicPage } from '../features/status/PublicPage.jsx'
import { StatusEditor } from '../features/status/StatusEditor.jsx'
import { AccountPage } from '../features/auth/AccountPage.jsx'
import { AuthPage } from '../features/auth/AuthPage.jsx'
import { authRequest, errorMessage } from './api.js'
import { MonitorsPage } from '../features/monitors/MonitorsPage.jsx'
import { AnalyticsPage } from '../features/monitors/AnalyticsPage.jsx'
import { ConnectionCheck } from '../features/health/ConnectionCheck.jsx'
import { Brand } from '../features/health/ServicePanel.jsx'
import { Workspace } from './Workspace.jsx'

export function App() {
  // # Visitors never have to restore a session or load the private workspace.
  const match = useMatch('/status/:slug')
  if (match) return <PublicPage key={match.params.slug} slug={match.params.slug} />
  return <SessionApp />
}

// # Restore the server session before rendering private routes
function SessionApp() {
  const [user, setUser] = useState(undefined)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let active = true
    authRequest('me')
      .then((account) => {
        if (active) setUser(account)
      })
      .catch((error) => {
        if (!active) return
        if (!['SIGN_IN_REQUIRED', 'AUTH_UNAVAILABLE'].includes(error.code))
          setProblem(errorMessage(error))
        setUser(null)
      })
    return () => {
      active = false
    }
  }, [])

  // # Other tabs can invalidate this session by logging out or changing passwords
  useEffect(() => {
    if (!user) return
    let active = true
    async function recheck() {
      try {
        const account = await authRequest('me')
        if (active) setUser(account)
      } catch (error) {
        if (active && error.code === 'SIGN_IN_REQUIRED') setUser(null)
      }
    }
    window.addEventListener('focus', recheck)
    return () => {
      active = false
      window.removeEventListener('focus', recheck)
    }
  }, [user])

  if (user === undefined)
    return (
      <div className="loading" role="status">
        Loading PulseWatch…
      </div>
    )
  const home = user ? '/dashboard' : '/login'
  function publicPage(register) {
    if (user) return <Navigate to={home} replace />
    if (problem)
      return (
        <main className="settings">
          <p role="alert">{problem}</p>
          <button className="primary" onClick={() => window.location.reload()}>
            Try again
          </button>
          <Link to="/health">Service health</Link>
        </main>
      )
    return <AuthPage key={String(register)} register={register} onUser={setUser} />
  }
  return (
    <Routes>
      <Route path="/login" element={publicPage(false)} />
      <Route path="/register" element={publicPage(true)} />
      {/* # The workspace persists between screens and resets when the account changes. */}
      {user ? (
        <Route element={<Workspace key={user.id} user={user} onUser={setUser} />}>
          <Route
            path="/dashboard"
            element={<MonitorsPage key="dashboard" overview onUser={setUser} />}
          />
          <Route path="/monitors" element={<MonitorsPage key="monitors" onUser={setUser} />} />
          <Route path="/monitors/:id" element={<AnalyticsPage onUser={setUser} />} />
          <Route path="/incidents" element={<IncidentsPage onUser={setUser} />} />
          <Route path="/status-page" element={<StatusEditor onUser={setUser} />} />
          <Route
            path="/notifications"
            element={<NotificationsPage user={user} onUser={setUser} />}
          />
          <Route path="/account" element={<AccountPage user={user} onUser={setUser} />} />
          <Route path="/health" element={<ConnectionCheck />} />
        </Route>
      ) : (
        <Route
          path="/health"
          element={
            <Shell destination="/login" label="Sign in">
              <ConnectionCheck />
            </Shell>
          }
        />
      )}
      <Route path="*" element={<Navigate to={home} replace />} />
    </Routes>
  )
}

function Shell({ children, destination, label }) {
  return (
    <>
      <header>
        <Brand />
        <Link to={destination}>{label}</Link>
      </header>
      {children}
    </>
  )
}
