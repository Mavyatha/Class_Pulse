import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import { AuthProvider } from './auth/AuthContext.jsx'
import { useAuth } from './auth/useAuth.js'
import { AppShell } from './components/AppShell.jsx'
import { ProtectedRoute } from './components/ProtectedRoute.jsx'
import { DashboardPage } from './pages/DashboardPage.jsx'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.jsx'
import { LoginPage } from './pages/LoginPage.jsx'
import { RegisterPage } from './pages/RegisterPage.jsx'
import { ResetPasswordPage } from './pages/ResetPasswordPage.jsx'
import { SettingsPage } from './pages/SettingsPage.jsx'
import { TimetablePage } from './pages/TimetablePage.jsx'

const AttendancePage = lazy(() =>
  import('./pages/AttendancePage.jsx').then((module) => ({ default: module.AttendancePage })),
)
const AssignmentsPage = lazy(() =>
  import('./pages/AssignmentsPage.jsx').then((module) => ({ default: module.AssignmentsPage })),
)
const FeesPage = lazy(() =>
  import('./pages/FeesPage.jsx').then((module) => ({ default: module.FeesPage })),
)
const MarksPage = lazy(() =>
  import('./pages/MarksPage.jsx').then((module) => ({ default: module.MarksPage })),
)
const AdminManagementPage = lazy(() =>
  import('./pages/AdminManagementPage.jsx').then((module) => ({ default: module.AdminManagementPage })),
)
const AnnouncementsPage = lazy(() =>
  import('./pages/AnnouncementsPage.jsx').then((module) => ({ default: module.AnnouncementsPage })),
)
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage.jsx').then((module) => ({ default: module.NotificationsPage })),
)
const StaffDashboardPage = lazy(() =>
  import('./pages/StaffDashboardPage.jsx').then((module) => ({ default: module.StaffDashboardPage })),
)
const ClubDashboardPage = lazy(() =>
  import('./pages/ClubDashboardPage.jsx').then((module) => ({ default: module.ClubDashboardPage })),
)
const ClubEventsPage = lazy(() =>
  import('./pages/ClubEventsPage.jsx').then((module) => ({ default: module.ClubEventsPage })),
)

function HomeRedirect() {
  const { status, user } = useAuth()
  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 text-sm font-medium text-slate-600" role="status">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
        Loading classPulse…
      </div>
    )
  }
  return <Navigate to={status === 'authenticated' && user ? '/dashboard' : '/login'} replace />
}

function DashboardRouter() {
  const { user } = useAuth()
  if (user?.role === 'clubCoordinator') return <ClubDashboardPage />
  return user?.role === 'admin' || user?.role === 'faculty'
    ? <StaffDashboardPage />
    : <DashboardPage />
}

function AppRoutes() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500" role="status">Loading module…</div>}>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route path="/dashboard" element={<DashboardRouter />} />
            <Route path="/clubs" element={<ClubDashboardPage />} />
            <Route path="/events" element={<ClubEventsPage />} />
            <Route path="/timetable" element={<TimetablePage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/marks" element={<MarksPage />} />
            <Route element={<ProtectedRoute allowedRoles={['student', 'admin']} />}>
              <Route path="/fees" element={<FeesPage />} />
            </Route>
            <Route path="/assignments" element={<AssignmentsPage />} />
            <Route path="/announcements" element={<AnnouncementsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
              <Route path="/management" element={<AdminManagementPage />} />
            </Route>
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
