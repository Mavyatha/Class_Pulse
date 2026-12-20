import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { getApiErrorMessage, portalApi } from '../services/api.js'

function localDate(value) {
  const date = value || new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function monthCalendar(month) {
  const [year, monthNumber] = month.split('-').map(Number)
  const firstDay = new Date(year, monthNumber - 1, 1)
  const offset = (firstDay.getDay() + 6) % 7
  const count = new Date(year, monthNumber, 0).getDate()
  return [
    ...Array(offset).fill(null),
    ...Array.from({ length: count }, (_, index) => index + 1),
  ]
}

function AttendanceCard({ label, value, note }) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-2 text-3xl font-semibold text-slate-950">{value}</p>
        <p className="mt-1 text-xs text-slate-500">{note}</p>
      </CardContent>
    </Card>
  )
}

function StudentAttendance({ summary, loading, error }) {
  const [month, setMonth] = useState(() => localDate().slice(0, 7))
  const days = useMemo(() => monthCalendar(month), [month])
  const statusesByDate = useMemo(() => {
    const result = new Map()
    for (const record of summary?.calendar || []) {
      if (!record.date.startsWith(month)) continue
      const current = result.get(record.date) || new Set()
      current.add(record.status)
      result.set(record.date, current)
    }
    return result
  }, [month, summary])
  const statusClass = {
    present: 'bg-emerald-100 text-emerald-800',
    absent: 'bg-rose-100 text-rose-800',
    excused: 'bg-amber-100 text-amber-800',
    mixed: 'bg-brand-100 text-brand-800',
  }

  if (loading) {
    return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading attendance…</p>
  }

  return (
    <div className="space-y-6">
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {summary?.overall.belowThreshold && (
        <MessageBox variant="error" title="Attendance shortage">
          Your attendance is below 75%. Attend {summary.overall.classesToAttend} consecutive
          classes to reach the threshold, assuming no further absences.
        </MessageBox>
      )}
      {!summary?.overall.conducted && (
        <MessageBox variant="info">No attendance has been recorded for your account yet.</MessageBox>
      )}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Attendance overview">
        <AttendanceCard
          label="Overall attendance"
          value={summary?.overall.percentage === null || summary?.overall.percentage === undefined
            ? '—'
            : `${summary.overall.percentage.toFixed(1)}%`}
          note={`${summary?.overall.conducted || 0} classes conducted`}
        />
        <AttendanceCard label="Classes attended" value={summary?.overall.present || 0} note="Marked present" />
        <AttendanceCard label="Classes absent" value={summary?.overall.absent || 0} note="Marked absent" />
        <AttendanceCard label="Excused" value={summary?.overall.excused || 0} note="Excluded from percentage" />
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">BY SUBJECT</p>
            <CardTitle className="mt-2 text-lg">Attendance summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {summary?.subjects?.length ? summary.subjects.map((subject) => (
              <div key={subject.subjectId} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{subject.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{subject.code} · {subject.conducted} conducted</p>
                  </div>
                  <span className={`text-sm font-bold ${subject.belowThreshold ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {subject.percentage === null ? '—' : `${subject.percentage.toFixed(1)}%`}
                  </span>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${subject.belowThreshold ? 'bg-rose-500' : 'bg-emerald-500'}`}
                    style={{ width: `${Math.min(subject.percentage || 0, 100)}%` }}
                  />
                </div>
                {subject.belowThreshold && (
                  <p className="mt-2 text-xs font-medium text-rose-700">
                    Attend {subject.classesToAttend} consecutive classes to reach 75%.
                  </p>
                )}
              </div>
            )) : <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">Subject records will appear here.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">MONTH VIEW</p>
              <CardTitle className="mt-2 text-lg">Attendance calendar</CardTitle>
            </div>
            <Input
              label="Month"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="w-44"
            />
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                <span key={day} className="py-2 font-semibold text-slate-500">{day}</span>
              ))}
              {days.map((day, index) => {
                if (!day) return <span key={`empty-${index}`} />
                const date = `${month}-${String(day).padStart(2, '0')}`
                const statuses = statusesByDate.get(date)
                const status = statuses?.size > 1 ? 'mixed' : statuses ? [...statuses][0] : ''
                return (
                  <span
                    key={date}
                    title={status ? `${date}: ${status}` : date}
                    className={`rounded-lg py-2 font-medium ${status ? statusClass[status] : 'text-slate-600'}`}
                  >
                    {day}
                  </span>
                )
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-600">
              {Object.entries({ present: 'Present', absent: 'Absent', excused: 'Excused', mixed: 'Mixed day' }).map(([status, label]) => (
                <span key={status} className="inline-flex items-center gap-1.5">
                  <span className={`h-3 w-3 rounded ${statusClass[status]}`} />
                  {label}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">MONTHLY HISTORY</p>
          <CardTitle className="mt-2 text-lg">Classes by month</CardTitle>
        </CardHeader>
        <CardContent>
          {summary?.monthly?.length ? (
            <>
              <div className="mb-5 overflow-x-auto">
                <div className="flex h-40 min-w-[24rem] items-end justify-around gap-3 border-b border-slate-200 px-2">
                  {summary.monthly.slice(-6).map((item) => {
                    const maximum = Math.max(...summary.monthly.map((month) =>
                      month.present + month.absent + month.excused
                    ), 1)
                    const total = item.present + item.absent + item.excused
                    return (
                      <div key={item.month} className="flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-1">
                        <div
                          role="img"
                          aria-label={`${item.month}: ${item.present} present, ${item.absent} absent, ${item.excused} excused`}
                          title={`${item.month}: ${item.present} present, ${item.absent} absent, ${item.excused} excused`}
                          className="flex h-32 w-8 flex-col-reverse overflow-hidden rounded-t-lg bg-slate-100 sm:w-10"
                        >
                          <span className="shrink-0 bg-brand-600" style={{ height: `${(item.present / maximum) * 100}%` }} />
                          <span className="shrink-0 bg-rose-300" style={{ height: `${(item.absent / maximum) * 100}%` }} />
                          <span className="shrink-0 bg-brand-200" style={{ height: `${(item.excused / maximum) * 100}%` }} />
                        </div>
                        <span className="max-w-full truncate text-[10px] text-slate-500">{item.month.slice(5)}</span>
                        <span className="sr-only">{total} classes recorded</span>
                      </div>
                    )
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand-600" />Present</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose-300" />Absent</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand-200" />Excused</span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[32rem] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="py-2">Month</th><th>Present</th><th>Absent</th><th>Excused</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.monthly.map((item) => (
                      <tr key={item.month}>
                        <td className="py-3 font-medium text-slate-800">{item.month}</td>
                        <td>{item.present}</td><td>{item.absent}</td><td>{item.excused}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : <p className="text-sm text-slate-500">Monthly history appears after attendance is recorded.</p>}
        </CardContent>
      </Card>
    </div>
  )
}

function StaffAttendance({ role }) {
  const [subjects, setSubjects] = useState([])
  const [subjectId, setSubjectId] = useState('')
  const [date, setDate] = useState(localDate())
  const [sessionKey, setSessionKey] = useState('default')
  const [department, setDepartment] = useState('')
  const [section, setSection] = useState('')
  const [students, setStudents] = useState([])
  const [records, setRecords] = useState({})
  const [report, setReport] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    portalApi.subjects()
      .then(({ data }) => {
        if (!active) return
        setSubjects(data)
        setSubjectId(data[0]?._id || '')
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load subjects.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!subjectId) return undefined
    let active = true
    portalApi.attendanceRoster(subjectId)
      .then(({ data }) => {
        if (!active) return
        setStudents(data)
        setRecords(Object.fromEntries(data.map((student) => [student._id, ''])))
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load this subject roster.'))
      })
    return () => { active = false }
  }, [subjectId])

  useEffect(() => {
    if (!subjectId) return undefined
    let active = true
    portalApi.attendanceReports({
      subjectId,
      ...(role === 'admin' && department ? { department } : {}),
      ...(role === 'admin' && section ? { section } : {}),
    })
      .then(({ data }) => { if (active) setReport(data) })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load attendance reports.'))
      })
    return () => { active = false }
  }, [subjectId, department, section, role])

  async function saveAttendance(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (Object.values(records).some((status) => !status)) {
      setError('Choose an attendance status for every student before saving.')
      return
    }
    setSaving(true)
    try {
      const { data } = await portalApi.saveAttendanceSession({
        subjectId,
        date,
        sessionKey,
        records: students.map((student) => ({ studentId: student._id, status: records[student._id] })),
      })
      setMessage(`Attendance saved for ${data.saved} students.`)
      const { data: reportData } = await portalApi.attendanceReports({ subjectId })
      setReport(reportData)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to save attendance.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading subjects…</p>

  return (
    <div className="space-y-6">
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="success">{message}</MessageBox>}
      {!subjects.length ? (
        <MessageBox variant="info">No subjects are assigned yet. An administrator must create a subject and assign its faculty.</MessageBox>
      ) : (
        <>
          <Card>
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">FACULTY WORKSPACE</p>
              <CardTitle className="mt-2 text-lg">Mark a class session</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveAttendance} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <SelectField id="attendance-subject" label="Subject" value={subjectId} onChange={(event) => {
                    setStudents([])
                    setRecords({})
                    setReport([])
                    setSubjectId(event.target.value)
                  }}>
                    {subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.code} · {subject.name}</option>)}
                  </SelectField>
                  <Input label="Date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
                  <Input label="Session / period" value={sessionKey} onChange={(event) => setSessionKey(event.target.value)} maxLength={40} required />
                  {role === 'admin' && <Input label="Report department filter" value={department} onChange={(event) => setDepartment(event.target.value)} maxLength={100} />}
                  {role === 'admin' && <Input label="Report section filter" value={section} onChange={(event) => setSection(event.target.value)} maxLength={30} />}
                </div>
                {students.length ? (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[36rem] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Roll number</th><th className="px-4 py-3">Status</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {students.map((student) => (
                          <tr key={student._id}>
                            <td className="px-4 py-3 font-medium text-slate-800">{student.name}</td>
                            <td className="px-4 py-3 text-slate-600">{student.rollNumber}</td>
                            <td className="px-4 py-3">
                              <select
                                aria-label={`Attendance for ${student.name}`}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                                value={records[student._id] || ''}
                                onChange={(event) => setRecords((current) => ({ ...current, [student._id]: event.target.value }))}
                              >
                                <option value="">Select status</option>
                                <option value="present">Present</option>
                                <option value="absent">Absent</option>
                                <option value="excused">Excused</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No students match this subject’s department, year, semester and section.</p>}
                <div className="flex justify-end">
                  <Button type="submit" disabled={saving || !students.length}>{saving ? 'Saving attendance…' : 'Save attendance'}</Button>
                </div>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">REPORT</p>
              <CardTitle className="mt-2 text-lg">Recent attendance records</CardTitle>
            </CardHeader>
            <CardContent>
              {report.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[40rem] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-slate-500">
                      <tr><th className="py-2">Date</th><th>Session</th><th>Student</th><th>Roll number</th><th>Status</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.slice(0, 100).map((item) => (
                        <tr key={item._id}>
                          <td className="py-3">{new Date(item.date).toLocaleDateString()}</td>
                          <td>{item.sessionKey}</td>
                          <td>{item.studentId?.name}</td>
                          <td>{item.studentId?.rollNumber}</td>
                          <td className="capitalize">{item.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-slate-500">No attendance records for this subject yet.</p>}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

export function AttendancePage() {
  const { user } = useAuth()
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const isStudent = (user?.role || 'student') === 'student'

  useEffect(() => {
    if (!isStudent) return undefined
    let active = true
    portalApi.attendanceSummary()
      .then(({ data }) => { if (active) setSummary(data) })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load attendance.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [isStudent])

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-brand-700">ACADEMICS</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Attendance</h1>
        <p className="mt-2 text-sm text-slate-600">
          {isStudent ? 'Review your recorded attendance and shortage alerts.' : 'Record attendance for assigned classes and review reports.'}
        </p>
      </header>
      {isStudent
        ? <StudentAttendance summary={summary} loading={loading} error={error} />
        : <StaffAttendance role={user?.role || 'faculty'} />}
    </div>
  )
}
