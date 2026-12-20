import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { authApi, getApiErrorMessage, portalApi } from '../services/api.js'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const JS_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function minutes(value) {
  const [hours, mins] = (value || '00:00').split(':').map(Number)
  return hours * 60 + mins
}

function StatCard({ label, value, note }) {
  return (
    <Card>
      <CardContent className="p-5 sm:p-6">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
          {value}
        </p>
        <p className="mt-1 text-xs text-slate-500">{note}</p>
      </CardContent>
    </Card>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const [timetables, setTimetables] = useState([])
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => new Date())
  const [overview, setOverview] = useState(null)
  const today = JS_DAYS[now.getDay()]
  const overviewLoading = user?.role === 'student' && overview?.role !== 'student'
  const overviewErrors = overview?.role === 'student' ? overview.errors : []

  useEffect(() => {
    let active = true
    Promise.all([authApi.timetable(), authApi.settings()])
      .then(([timetableResponse, settingsResponse]) => {
        if (!active) return
        setTimetables(timetableResponse.data)
        setSettings(settingsResponse.data)
        setError('')
      })
      .catch((requestError) => {
        if (active) {
          setError(
            getApiErrorMessage(requestError, 'Unable to load your dashboard right now.'),
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (user?.role !== 'student') {
      return undefined
    }
    let active = true
    Promise.allSettled([
      portalApi.attendanceSummary(),
      portalApi.marksSummary(),
      portalApi.assignments(),
      portalApi.fees(),
      portalApi.announcements(),
      portalApi.notifications(true),
    ])
      .then((results) => {
        if (!active) return
        const values = results.map((result) => result.status === 'fulfilled' ? result.value.data : null)
        const errors = results
          .filter((result) => result.status === 'rejected')
          .map((result) => getApiErrorMessage(result.reason, 'Some dashboard information could not be loaded.'))
        setOverview({
          role: 'student',
          attendance: values[0],
          marks: values[1],
          assignments: values[2],
          fees: values[3],
          announcements: values[4],
          unreadCount: results[5].status === 'fulfilled' ? results[5].value.data.unreadCount : null,
          errors,
        })
      })
    return () => { active = false }
  }, [user?.role])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const weeklyCount = useMemo(
    () => timetables.reduce((count, timetable) => count + (timetable.slots?.length || 0), 0),
    [timetables],
  )
  const todaySlots = useMemo(() => {
    const timetable = timetables.find((entry) => entry.day === today)
    return [...(timetable?.slots || [])].sort((a, b) =>
      (a.startTime || '').localeCompare(b.startTime || ''),
    )
  }, [timetables, today])

  const currentMinute = now.getHours() * 60 + now.getMinutes()
  const currentClass = todaySlots.find(
    (slot) => minutes(slot.startTime) <= currentMinute && minutes(slot.endTime) > currentMinute,
  )
  const nextClass = currentClass || todaySlots.find((slot) => minutes(slot.startTime) >= currentMinute)
  const minutesUntilNext = nextClass && !currentClass
    ? Math.max(0, minutes(nextClass.startTime) - currentMinute)
    : null
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
  const assignmentsLoaded = Array.isArray(overview?.assignments)
  const feesLoaded = Array.isArray(overview?.fees)
  const pendingAssignments = (overview?.assignments || []).filter((assignment) =>
    !assignment.submission && new Date(assignment.dueAt) >= now,
  )
  const overdueAssignments = (overview?.assignments || []).filter((assignment) =>
    !assignment.submission && new Date(assignment.dueAt) < now,
  )
  const pendingFees = (overview?.fees || []).filter((fee) => fee.pendingAmount > 0)
  const feeBalances = pendingFees.reduce((totals, fee) => {
    totals[fee.currency] = (totals[fee.currency] || 0) + fee.pendingAmount
    return totals
  }, {})
  const latestMark = (overview?.marks?.subjects || [])
    .flatMap((subject) => (subject.marks || []).map((mark) => ({
      ...mark,
      subject: subject.subject,
      semester: subject.semester,
    })))
    .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt))[0]
  const upcomingDeadlines = [
    ...pendingAssignments.map((assignment) => ({
      key: `assignment-${assignment._id}`,
      kind: 'Assignment',
      title: assignment.title,
      detail: assignment.subjectId?.name || 'Course assignment',
      dueAt: assignment.dueAt,
      href: '/assignments',
    })),
    ...pendingFees.map((fee) => ({
      key: `fee-${fee._id}`,
      kind: 'Fee',
      title: `Semester ${fee.semester} fee`,
      detail: `${fee.currency} ${fee.pendingAmount.toFixed(2)} pending`,
      dueAt: fee.dueAt,
      href: '/fees',
    })),
  ].sort((left, right) => new Date(left.dueAt) - new Date(right.dueAt)).slice(0, 5)

  if (loading) {
    return (
      <div className="flex min-h-72 items-center justify-center gap-3 text-sm font-medium text-slate-600" role="status">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
        Loading your schedule…
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold text-brand-700">{user?.role === 'student' ? dateLabel : `${user?.role || 'Student'} portal`}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Good day, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {user?.role === 'student' ? 'Here’s what’s happening with your classes today.' : 'Your teaching and administration tools are ready.'}
          </p>
        </div>
        <Button as={Link} to={user?.role === 'admin' ? '/management' : '/timetable'}>
          {user?.role === 'admin' ? 'College management' : 'Manage timetable'}
          <span aria-hidden="true">→</span>
        </Button>
      </header>

      {error && <MessageBox variant="error">{error}</MessageBox>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Schedule summary">
        <StatCard label="Classes this week" value={weeklyCount} note="Across all scheduled days" />
        <StatCard label="Classes today" value={todaySlots.length} note={`${today} schedule`} />
        <StatCard
          label={currentClass ? 'Happening now' : 'Next class'}
          value={
            currentClass
              ? 'In progress'
              : minutesUntilNext === null
                ? '—'
                : minutesUntilNext < 60
                  ? `${minutesUntilNext} min`
                  : `${Math.floor(minutesUntilNext / 60)}h ${minutesUntilNext % 60}m`
          }
          note={nextClass ? `${nextClass.subject} · ${nextClass.startTime}` : 'No more classes today'}
        />
      </section>

      {user?.role === 'student' && (
        <section className="space-y-5" aria-label="Academic overview">
          {overviewErrors.length > 0 && (
            <MessageBox variant="error">{overviewErrors.join(' ')}</MessageBox>
          )}
          {overviewLoading && <p className="text-sm text-slate-500" role="status">Loading your academic overview…</p>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
            <StatCard
              label="Attendance"
              value={overview?.attendance?.overall?.percentage === null || overview?.attendance?.overall?.percentage === undefined
                ? '—'
                : `${overview.attendance.overall.percentage.toFixed(1)}%`}
              note={!overview?.attendance
                ? 'Attendance could not be loaded'
                : overview.attendance.overall?.belowThreshold
                  ? `${overview.attendance.overall.classesToAttend} classes to reach 75%`
                  : `${overview.attendance.overall?.present || 0} classes attended`}
            />
            <StatCard
              label="CGPA"
              value={typeof overview?.marks?.cgpa === 'number' ? overview.marks.cgpa.toFixed(2) : '—'}
              note={!overview?.marks
                ? 'Published marks could not be loaded'
                : overview.marks.gradingConfigured
                  ? 'From published marks and configured grades'
                  : 'No configured published result yet'}
            />
            <StatCard
              label="Latest published mark"
              value={latestMark ? `${latestMark.obtained}/${latestMark.maximum}` : '—'}
              note={latestMark
                ? `${latestMark.subject} · ${latestMark.label}`
                : overview?.marks ? 'No published exam marks yet' : 'Published marks could not be loaded'}
            />
            <StatCard
              label="Assignments due"
              value={pendingAssignments.length}
              note={assignmentsLoaded
                ? `${overdueAssignments.length} overdue · ${pendingAssignments.length} pending`
                : 'Assignment data could not be loaded'}
            />
            <StatCard
              label="Pending fees"
              value={!feesLoaded
                ? '—'
                : Object.keys(feeBalances).length
                ? Object.entries(feeBalances).map(([currency, amount]) => `${currency} ${amount.toFixed(2)}`).join(' · ')
                : '—'}
              note={!feesLoaded
                ? 'Fee records could not be loaded'
                : pendingFees.length
                  ? `${pendingFees.length} fee record${pendingFees.length === 1 ? '' : 's'} pending`
                  : 'No outstanding fees'}
            />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">CAMPUS UPDATES</p>
                  <CardTitle className="mt-2 text-lg">Recent announcements</CardTitle>
                </div>
                <Button as={Link} to="/announcements" size="sm" variant="secondary">View all</Button>
              </CardHeader>
              <CardContent>
                {overview?.announcements?.length ? (
                  <ul className="divide-y divide-slate-100">
                    {overview.announcements.slice(0, 3).map((announcement) => (
                      <li key={announcement._id} className="py-3 first:pt-0 last:pb-0">
                        <p className="text-sm font-semibold text-slate-800">{announcement.title}</p>
                        <p className="mt-1 line-clamp-2 text-sm text-slate-600">{announcement.body}</p>
                      </li>
                    ))}
                  </ul>
                ) : overview?.announcements
                  ? <p className="text-sm text-slate-500">No recent announcements.</p>
                  : <p className="text-sm text-slate-500">{overviewLoading ? 'Loading announcements…' : 'Announcements could not be loaded.'}</p>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">YOUR CAMPUS</p>
                  <CardTitle className="mt-2 text-lg">Profile and reminders</CardTitle>
                </div>
                <Button as={Link} to="/notifications" size="sm" variant="secondary">Notifications{overview?.unreadCount ? ` · ${overview.unreadCount}` : ''}</Button>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-slate-600">
                <p><span className="font-medium text-slate-800">Department:</span> {user?.department || 'Not set'}</p>
                <p><span className="font-medium text-slate-800">Year / semester:</span> {user?.year || '—'} / {user?.semester || '—'}</p>
                <p><span className="font-medium text-slate-800">Section:</span> {user?.section || 'Not assigned'}</p>
                <p><span className="font-medium text-slate-800">Email:</span> {user?.email}</p>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">WHAT’S NEXT</p>
              <CardTitle className="mt-2 text-lg">Upcoming deadlines and reminders</CardTitle>
            </CardHeader>
            <CardContent>
              {upcomingDeadlines.length ? (
                <ul className="divide-y divide-slate-100">
                  {upcomingDeadlines.map((deadline) => (
                    <li key={deadline.key} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{deadline.kind}</p>
                        <p className="mt-1 text-sm font-semibold text-slate-800">{deadline.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{deadline.detail}</p>
                      </div>
                      <div className="text-right">
                        <time className="block text-xs text-slate-600" dateTime={deadline.dueAt}>
                          {new Date(deadline.dueAt).toLocaleString()}
                        </time>
                        <Button as={Link} to={deadline.href} size="sm" variant="subtle" className="mt-2">Open</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : assignmentsLoaded && feesLoaded
                ? <p className="text-sm text-slate-500">No upcoming assignment or fee deadlines.</p>
                : <p className="text-sm text-slate-500">Deadline information could not be loaded.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">QUICK NAVIGATION</p>
              <CardTitle className="mt-2 text-lg">Your college modules</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {[
                ['Attendance', '/attendance'],
                ['Marks', '/marks'],
                ['Assignments', '/assignments'],
                ['Fees', '/fees'],
                ['Announcements', '/announcements'],
                ['Notifications', '/notifications'],
                ['Profile', '/settings'],
              ].map(([label, to]) => (
                <Button key={to} as={Link} to={to} variant="secondary" size="sm">{label}</Button>
              ))}
            </CardContent>
          </Card>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.4fr_0.8fr]">
        <Card>
          <CardHeader className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
                TODAY · {today.toUpperCase()}
              </p>
              <CardTitle className="mt-2 text-lg">Your class schedule</CardTitle>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              {todaySlots.length} {todaySlots.length === 1 ? 'class' : 'classes'}
            </span>
          </CardHeader>
          <CardContent>
            {todaySlots.length ? (
              <ol className="divide-y divide-slate-100">
                {todaySlots.map((slot, index) => {
                  const ongoing =
                    minutes(slot.startTime) <= currentMinute &&
                    minutes(slot.endTime) > currentMinute
                  const upcoming = !ongoing && minutes(slot.startTime) > currentMinute
                  return (
                    <li
                      key={slot._id || `${slot.startTime}-${slot.subject}-${index}`}
                      className="flex gap-3 py-4 first:pt-0 last:pb-0 sm:gap-4"
                    >
                      <div className="w-24 shrink-0 pt-0.5">
                        <p className="text-sm font-semibold tabular-nums text-slate-800">
                          {slot.startTime}
                        </p>
                        <p className="mt-1 text-xs tabular-nums text-slate-500">
                          until {slot.endTime}
                        </p>
                      </div>
                      <span
                        className={`mt-1 w-1 shrink-0 self-stretch rounded-full ${
                          ongoing ? 'bg-emerald-500' : upcoming ? 'bg-brand-500' : 'bg-slate-200'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-slate-900">
                            {slot.subject}
                          </h3>
                          {ongoing && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              In progress
                            </span>
                          )}
                          {upcoming && index === todaySlots.findIndex((entry) => entry === nextClass) && (
                            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                              Up next
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {[slot.faculty, slot.building].filter(Boolean).join(' · ') || 'Class details not added'}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold text-slate-800">{slot.roomNo || '—'}</p>
                        <p className="mt-1 text-xs text-slate-500">Room</p>
                      </div>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <div className="rounded-xl bg-slate-50 px-4 py-8 text-center">
                <p className="text-sm font-semibold text-slate-800">Nothing on the schedule today</p>
                <p className="mt-1 text-sm text-slate-500">
                  Add classes to your timetable to see them here.
                </p>
                <Button as={Link} to="/timetable" variant="secondary" size="sm" className="mt-4">
                  Add a class
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
              YOUR WEEK
            </p>
            <CardTitle className="mt-2 text-lg">Schedule at a glance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {DAYS.map((day) => {
              const count = timetables.find((entry) => entry.day === day)?.slots?.length || 0
              const active = day === today
              return (
                <div key={day} className="flex items-center gap-3">
                  <span className={`w-9 text-xs font-semibold ${active ? 'text-brand-700' : 'text-slate-500'}`}>
                    {day.slice(0, 3)}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${active ? 'bg-brand-500' : 'bg-slate-300'}`}
                      style={{ width: `${weeklyCount ? Math.max(4, (count / Math.max(weeklyCount, 1)) * 100) : 0}%` }}
                    />
                  </div>
                  <span className="w-6 text-right text-xs font-medium tabular-nums text-slate-600">
                    {count}
                  </span>
                </div>
              )
            })}
            <div className="mt-5 rounded-xl bg-brand-50 p-4">
              <p className="text-sm font-semibold text-brand-900">Reminder settings</p>
              <p className="mt-1 text-xs leading-5 text-brand-800">
                {settings?.emailEnabled
                  ? `Email reminders are on, ${settings.reminderTime} minutes before class.`
                  : 'Email reminders are currently turned off.'}
              </p>
              <Button as={Link} to="/settings" variant="subtle" size="sm" className="mt-3">
                Review settings
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
