import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { getApiErrorMessage, portalApi } from '../services/api.js'

function StatCard({ label, value, note }) {
  return (
    <Card>
      <CardContent className="p-5 sm:p-6">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
        <p className="mt-1 text-xs text-slate-500">{note}</p>
      </CardContent>
    </Card>
  )
}

const FACULTY_REQUESTS = [
  ['subjects', () => portalApi.subjects()],
  ['assignments', () => portalApi.assignments()],
  ['attendance', () => portalApi.attendanceReports()],
  ['marks', () => portalApi.marksReports()],
  ['announcements', () => portalApi.announcements()],
  ['notifications', () => portalApi.notifications(true)],
]

const ADMIN_REQUESTS = [
  ['users', () => portalApi.users()],
  ['subjects', () => portalApi.subjects()],
  ['assignments', () => portalApi.assignments()],
  ['fees', () => portalApi.fees()],
  ['payments', () => portalApi.payments()],
  ['announcements', () => portalApi.announcements()],
  ['notifications', () => portalApi.notifications(true)],
]

export function StaffDashboardPage() {
  const { user } = useAuth()
  const role = user?.role
  const [overview, setOverview] = useState(null)
  const [error, setError] = useState('')
  const loading = overview?.role !== role

  useEffect(() => {
    const requests = role === 'admin' ? ADMIN_REQUESTS : FACULTY_REQUESTS
    let active = true
    Promise.allSettled(requests.map(([, request]) => request()))
      .then((results) => {
        if (!active) return
        const values = {}
        const errors = []
        results.forEach((result, index) => {
          const [key] = requests[index]
          if (result.status === 'fulfilled') {
            values[key] = result.value.data
          } else {
            errors.push(getApiErrorMessage(result.reason, `Unable to load ${key}.`))
          }
        })
        setOverview({ role, ...values })
        setError(errors.join(' '))
      })
    return () => { active = false }
  }, [role])

  if (loading) {
    return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading your staff dashboard…</p>
  }

  const isAdmin = role === 'admin'
  const users = Array.isArray(overview.users) ? overview.users : null
  const assignments = Array.isArray(overview.assignments) ? overview.assignments : null
  const assignmentList = assignments || []
  const upcomingAssignments = assignments
    ? assignmentList.filter((assignment) => assignment.published && new Date(assignment.dueAt) >= new Date())
    .sort((left, right) => new Date(left.dueAt) - new Date(right.dueAt))
    .slice(0, 5)
    : []
  const subjects = Array.isArray(overview.subjects) ? overview.subjects : null
  const subjectList = subjects || []
  const fees = Array.isArray(overview.fees) ? overview.fees : null
  const payments = Array.isArray(overview.payments) ? overview.payments : null
  const attendance = Array.isArray(overview.attendance) ? overview.attendance : null
  const marks = Array.isArray(overview.marks) ? overview.marks : null
  const links = isAdmin
    ? [
      ['College management', '/management'],
      ['Attendance reports', '/attendance'],
      ['Marks and grading', '/marks'],
      ['Fee records', '/fees'],
      ['Assignments', '/assignments'],
      ['Announcements', '/announcements'],
      ['Notifications', '/notifications'],
    ]
    : [
      ['My subjects', '/marks'],
      ['Mark attendance', '/attendance'],
      ['Enter marks', '/marks'],
      ['Assignments', '/assignments'],
      ['Announcements', '/announcements'],
      ['Notifications', '/notifications'],
    ]

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">
            {isAdmin ? 'ADMIN DASHBOARD' : 'FACULTY DASHBOARD'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Welcome, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {isAdmin ? 'A live overview of college records and management tools.' : 'Your assigned subjects, class records, and assessment work.'}
          </p>
        </div>
        <Button as={Link} to={isAdmin ? '/management' : '/timetable'}>
          {isAdmin ? 'Manage college' : 'View timetable'}
          <span aria-hidden="true">→</span>
        </Button>
      </header>

      {error && <MessageBox variant="error">{error}</MessageBox>}

      {isAdmin ? (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Administration summary">
          <StatCard label="Students" value={users ? users.filter((item) => item.role === 'student').length : '—'} note="Registered student accounts" />
          <StatCard label="Faculty" value={users ? users.filter((item) => item.role === 'faculty').length : '—'} note="Faculty accounts" />
          <StatCard label="Subjects" value={subjects ? subjectList.filter((subject) => subject.active).length : '—'} note={subjects ? `${subjectList.length} total configured subjects` : 'Unable to load subjects'} />
          <StatCard label="Pending fees" value={fees ? fees.filter((fee) => fee.status !== 'Paid').length : '—'} note="Fee records with an outstanding balance" />
          <StatCard label="Payments to review" value={payments ? payments.filter((payment) => payment.status === 'pending').length : '—'} note="Student-submitted transactions" />
          <StatCard label="Assignments" value={assignments ? assignmentList.length : '—'} note="Across all subjects" />
        </section>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Faculty summary">
          <StatCard label="Assigned subjects" value={subjects ? subjectList.length : '—'} note="Subjects you can manage" />
          <StatCard label="Active assignments" value={assignments ? assignmentList.filter((item) => item.published).length : '—'} note="Published assignments" />
          <StatCard label="Student submissions" value={assignments ? assignmentList.reduce((total, item) => total + (item.submissionCount || 0), 0) : '—'} note="Submissions received across your assignments" />
          <StatCard label="Attendance records" value={attendance ? attendance.length : '—'} note="Records for your assigned subjects" />
          <StatCard label="Marks records" value={marks ? marks.length : '—'} note="Assessment entries for your subjects" />
          <StatCard label="Unread notifications" value={overview.notifications?.unreadCount ?? '—'} note="Announcements and account alerts" />
        </section>
      )}

      {!isAdmin && (
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">MY TEACHING</p>
            <CardTitle className="mt-2 text-lg">Assigned subjects</CardTitle>
          </CardHeader>
          <CardContent>
            {subjects?.length ? (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {subjectList.map((subject) => (
                  <li key={subject._id} className="rounded-xl border border-slate-200 p-4">
                    <p className="text-xs font-semibold text-brand-700">{subject.code}</p>
                    <p className="mt-1 font-semibold text-slate-900">{subject.name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {[subject.department, subject.year && `Year ${subject.year}`, subject.semester && `Semester ${subject.semester}`, subject.section].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            ) : subjects ? <p className="text-sm text-slate-500">No subjects have been assigned to your account yet.</p> : <p className="text-sm text-slate-500">Unable to load your assigned subjects.</p>}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">UPCOMING</p>
            <CardTitle className="mt-2 text-lg">Assignment deadlines</CardTitle>
          </CardHeader>
          <CardContent>
            {upcomingAssignments.length ? (
              <ul className="divide-y divide-slate-100">
                {upcomingAssignments.map((assignment) => (
                  <li key={assignment._id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{assignment.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{assignment.subjectId?.name || 'Subject'}</p>
                      <p className="mt-1 text-xs text-slate-500">{assignment.submissionCount || 0} submissions · {assignment.pendingCount || 0} pending</p>
                    </div>
                    <time className="shrink-0 text-right text-xs text-slate-600" dateTime={assignment.dueAt}>
                      {new Date(assignment.dueAt).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ul>
            ) : assignments
              ? <p className="text-sm text-slate-500">No upcoming published assignment deadlines.</p>
              : <p className="text-sm text-slate-500">Unable to load assignment deadlines.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">CAMPUS UPDATES</p>
              <CardTitle className="mt-2 text-lg">Recent announcements</CardTitle>
            </div>
            <Button as={Link} to="/announcements" size="sm" variant="secondary">Open</Button>
          </CardHeader>
          <CardContent>
            {overview.announcements?.length ? (
              <ul className="divide-y divide-slate-100">
                {overview.announcements.slice(0, 3).map((announcement) => (
                  <li key={announcement._id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-slate-800">{announcement.title}</p>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">{announcement.body}</p>
                  </li>
                ))}
              </ul>
            ) : overview.announcements ? <p className="text-sm text-slate-500">No announcements to show.</p> : <p className="text-sm text-slate-500">Unable to load announcements.</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">QUICK NAVIGATION</p>
          <CardTitle className="mt-2 text-lg">Staff tools</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {links.map(([label, to]) => <Button key={to} as={Link} to={to} size="sm" variant="secondary">{label}</Button>)}
        </CardContent>
      </Card>
    </div>
  )
}
