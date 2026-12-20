import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { Button } from './Button.jsx'
import { MessageBox } from './MessageBox.jsx'

export function ProtectedRoute({ allowedRoles }) {
  const { status, loadError, refreshUser, user } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600" role="status">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
          Checking your session…
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4">
        <MessageBox variant="error" title="Session check failed">
          {loadError}
        </MessageBox>
        <Button onClick={refreshUser}>Try again</Button>
      </div>
    )
  }

  if (status !== 'authenticated') {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location, message: 'Please sign in to continue.' }}
      />
    )
  }

  // Server-side checks remain the real control; this keeps people off pages their role cannot use.
  if (allowedRoles && !allowedRoles.includes(user?.role || 'student')) {
    return <Navigate to="/dashboard" replace state={{ message: 'You do not have access to that page.' }} />
  }

  return <Outlet />
}
