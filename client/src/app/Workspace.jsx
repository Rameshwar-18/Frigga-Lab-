import { useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity,
  Bell,
  ChevronRight,
  HeartPulse,
  Globe2,
  History,
  LayoutGrid,
  LogOut,
  Menu,
  Radio,
  Settings2,
  X,
} from 'lucide-react'
import { useAccountForm } from '../features/auth/useAccountForm.js'
import './workspace.css'
import { useReport } from './useReport.js'

const destinations = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutGrid },
  { path: '/monitors', label: 'Monitors', icon: Radio },
  { path: '/incidents', label: 'Incidents', icon: History },
  { path: '/notifications', label: 'Notifications', icon: Bell },
  { path: '/status-page', label: 'Status page', icon: Globe2 },
  { path: '/health', label: 'Service health', icon: HeartPulse },
  { path: '/account', label: 'Account settings', icon: Settings2 },
]

function Wordmark({ close }) {
  return (
    <Link className="wordmark" to="/dashboard" onClick={close}>
      <span>
        <Activity size={24} strokeWidth={2.5} />
      </span>{' '}
      PulseWatch
    </Link>
  )
}

// # Desktop and mobile use the same routes, session and sign-out action
function Navigation({ user, onUser, close, unread }) {
  const { submit, pending, notice } = useAccountForm(onUser)
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
  return (
    <div className="sidebar">
      <div className="sidebar-top">
        <Wordmark close={close} />
        {close && (
          <button onClick={close} aria-label="Close navigation">
            <X size={21} />
          </button>
        )}
      </div>
      <nav aria-label="Workspace">
        <p>Workspace</p>
        {destinations.map(({ path, label, icon: Icon }) => (
          <NavLink key={path} to={path} onClick={close}>
            <Icon size={19} strokeWidth={1.85} />
            {label}
            {path === '/notifications' && unread > 0 && (
              <span className="unread-count" aria-label={unread + ' unread'}>
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-space" aria-hidden="true">
        <svg viewBox="0 0 250 196" fill="none">
          {Array.from({ length: 22 }, (_, i) => (
            <path
              key={i}
              d={`M-10 ${40 + i * 6} C80 ${-44 + i * 10},128 ${230 - i * 8},260 ${54 + i * 4}`}
              stroke="currentColor"
              strokeWidth=".8"
            />
          ))}
        </svg>
      </div>
      <div className="sidebar-bottom">
        {notice && <p role="alert">{notice.message}</p>}
        <button disabled={pending} onClick={() => submit('logout', 'POST')}>
          <LogOut size={18} />
          {pending ? 'Signing out…' : 'Sign out'}
        </button>
        <Link className="workspace-account" to="/account" onClick={close}>
          <span className="avatar" aria-hidden="true">
            {initials.toUpperCase()}
          </span>
          <span>
            <strong>{user.name}</strong>
            <small>My workspace</small>
          </span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </div>
  )
}

// # Route changes close the native drawer, including back and forward navigation
export function Workspace({ user, onUser }) {
  const drawer = useRef(null)
  const [openKey, setOpenKey] = useState(null)
  const location = useLocation()
  // # A single poll keeps the desktop badge, mobile drawer and inbox in sync.
  const inbox = useReport('notifications', onUser)
  const unread = inbox.data?.unread
  return (
    <div className="workspace">
      {/* # Keyboard users can skip the sidebar on every workspace route. */}
      <a className="skip-nav" href="#workspace-content">
        Skip to content
      </a>
      <aside className="desktop-nav">
        <Navigation user={user} onUser={onUser} unread={unread} />
      </aside>
      <div className="mobile-bar">
        <Wordmark />
        <button
          aria-label="Open navigation"
          aria-haspopup="dialog"
          aria-expanded={openKey === location.key}
          aria-controls="workspace-menu"
          onClick={() => {
            drawer.current.showModal()
            setOpenKey(location.key)
          }}
        >
          <Menu size={23} />
        </button>
      </div>
      <dialog
        key={location.key}
        id="workspace-menu"
        onClose={() => setOpenKey(null)}
        className="nav-drawer"
        ref={drawer}
        aria-label="Workspace navigation"
        onClick={(event) => {
          if (event.target === event.currentTarget) drawer.current.close()
        }}
      >
        <Navigation
          user={user}
          onUser={onUser}
          unread={unread}
          close={() => drawer.current.close()}
        />
      </dialog>
      <div className="workspace-body" id="workspace-content" tabIndex={-1}>
        <Outlet context={inbox} />
      </div>
    </div>
  )
}
