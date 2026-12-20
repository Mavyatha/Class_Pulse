import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { Button } from './Button.jsx'
import { MessageBox } from './MessageBox.jsx'

const links = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/timetable', label: 'Timetable' },
  { to: '/attendance', label: 'Attendance' },
  { to: '/marks', label: 'Marks' },
  { to: '/fees', label: 'Fees', roles: ['student', 'admin'] },
  { to: '/assignments', label: 'Assignments' },
  { to: '/announcements', label: 'Announcements' },
  { to: '/notifications', label: 'Notifications' },
  { to: '/clubs', label: 'Club Dashboard' },
  { to: '/events', label: 'Events' },
  { to: '/management', label: 'Management', roles: ['admin'] },
  { to: '/settings', label: 'Profile & settings' },
]

const icons = {
  Dashboard: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  Timetable: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M7 14h3M14 14h3" /></>,
  Attendance: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
  Marks: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  Fees: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  Assignments: <><path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  Announcements: <><path d="m3 11 18-6v14L3 13v-2Z" /><path d="m7 14 2 6h4l-2-5M21 10a3 3 0 0 1 0 4" /></>,
  Notifications: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
  'Club Dashboard': <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  Events: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M8 14h3M8 17h7" /></>,
  Management: <><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4" /></>,
  'Profile & settings': <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0M19 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z" /></>,
}

function Brand() {
  return (
    <div className="flex items-center gap-3 px-2">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5F0E6] text-lg font-black text-[#171717]">
        C
      </span>
      <span>
        <span className="block text-sm font-bold tracking-tight text-[#F5F0E6]">ClassPulse</span>
        <span className="block text-xs text-[#D8CBB5]">Your campus, in sync</span>
      </span>
    </div>
  )
}

function NavIcon({ label }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0" aria-hidden="true">
      {icons[label]}
    </svg>
  )
}

export function AppShell() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const visibleLinks = links.filter((link) => !link.roles || link.roles.includes(user?.role || 'student'))

  async function handleSignOut() {
    setSigningOut(true)
    setLogoutError('')
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch {
      setLogoutError('Unable to sign out. Please check your connection and try again.')
    } finally {
      setSigningOut(false)
    }
  }

  function renderNavigation(mobile = false) {
    return visibleLinks.map((link) => (
      <NavLink
        key={link.to}
        to={link.to}
        onClick={() => mobile && setMenuOpen(false)}
        className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8CBB5] ${
          isActive
            ? 'bg-white/10 text-[#F5F0E6] shadow-sm'
            : 'text-[#D8CBB5] hover:bg-white/5 hover:text-[#F5F0E6]'
        }`}
      >
        <NavIcon label={link.label} />
        <span>{link.label}</span>
      </NavLink>
    ))
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-[#171717] px-4 py-6 text-[#F5F0E6] lg:flex">
        <NavLink to="/dashboard" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8CBB5]">
          <Brand />
        </NavLink>
        <nav aria-label="Main navigation" className="mt-9 flex-1 space-y-1 overflow-y-auto">
          {renderNavigation()}
        </nav>
        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="truncate px-2 text-sm font-semibold text-[#F5F0E6]">{user?.name}</p>
          <p className="mt-1 px-2 text-xs capitalize text-[#D8CBB5]">{user?.role || 'student'}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4 w-full !border-white/15 !bg-white/5 !text-[#F5F0E6] hover:!bg-white/10"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </Button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 bg-[#171717] text-[#F5F0E6] shadow-md lg:hidden">
        <div className="flex min-h-16 items-center justify-between gap-3 px-4 py-2">
          <NavLink to="/dashboard" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8CBB5]">
            <Brand />
          </NavLink>
          <Button
            variant="secondary"
            size="sm"
            className="!border-white/15 !bg-white/5 !p-2 !text-[#F5F0E6] hover:!bg-white/10"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="app-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
              {menuOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </Button>
        </div>
        {menuOpen && (
          <nav id="app-navigation" aria-label="Main navigation" className="space-y-1 border-t border-white/10 px-4 py-3">
            {renderNavigation(true)}
            <div className="border-t border-white/10 pt-3">
              <p className="mb-2 truncate text-sm font-medium text-[#D8CBB5]">{user?.name}</p>
              <Button
                variant="secondary"
                size="sm"
                className="w-full !border-white/15 !bg-white/5 !text-[#F5F0E6] hover:!bg-white/10"
                onClick={handleSignOut}
                disabled={signingOut}
              >
                {signingOut ? 'Signing out…' : 'Sign out'}
              </Button>
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {logoutError && <MessageBox variant="error" className="mb-5">{logoutError}</MessageBox>}
        <Outlet />
      </main>
    </div>
  )
}
