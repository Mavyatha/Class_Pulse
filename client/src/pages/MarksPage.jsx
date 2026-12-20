import { useEffect, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { getApiErrorMessage, portalApi } from '../services/api.js'

const CATEGORIES = [
  ['sessional1', 'Sessional 1'],
  ['sessional2', 'Sessional 2'],
  ['assignment', 'Assignment'],
  ['quiz', 'Quiz'],
  ['midterm', 'Midterm'],
  ['semester', 'Semester exam'],
]
const INTERNAL_CATEGORIES = CATEGORIES.filter(([value]) => value !== 'semester')
const EXTERNAL_CATEGORIES = CATEGORIES.filter(([value]) => value === 'semester')

function assessmentType(category) {
  return category === 'semester' ? 'External' : 'Internal'
}

function assessmentLabel(category) {
  return CATEGORIES.find(([value]) => value === category)?.[1] || category
}

function StudentMarks({ summary, schemes, loading, error }) {
  if (loading) return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading marks…</p>
  const activeScheme = schemes.find((scheme) => scheme.active)

  return (
    <div className="space-y-6">
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {!summary?.subjects?.length && (
        <MessageBox variant="info">Published marks will appear here when your faculty releases them.</MessageBox>
      )}
      {summary?.subjects?.length > 0 && !summary.gradingConfigured && (
        <MessageBox variant="info">Marks are available, but an administrator has not configured a grading scale for SGPA/CGPA yet.</MessageBox>
      )}
      <section className="grid gap-4 sm:grid-cols-2" aria-label="Academic performance">
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-medium text-slate-500">CGPA</p>
            <p className="mt-2 text-3xl font-semibold text-slate-950">
              {summary?.cgpa === null || summary?.cgpa === undefined ? '—' : summary.cgpa.toFixed(2)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Calculated from configured grade points and subject credits</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-medium text-slate-500">Active grading scale</p>
            <p className="mt-2 text-xl font-semibold text-slate-950">{activeScheme?.name || 'Not configured'}</p>
            <p className="mt-1 text-xs text-slate-500">{activeScheme?.department || 'Institution-wide scale'}</p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">SEMESTER RESULTS</p>
          <CardTitle className="mt-2 text-lg">SGPA history</CardTitle>
        </CardHeader>
        <CardContent>
          {summary?.semesters?.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {summary.semesters.map((semester) => (
                <div key={semester.semester} className="rounded-xl border border-slate-200 p-4">
                  <p className="text-xs font-semibold uppercase text-slate-500">Semester {semester.semester}</p>
                  <p className="mt-2 text-2xl font-semibold text-slate-950">
                    {semester.sgpa === null ? '—' : semester.sgpa.toFixed(2)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{semester.subjects} subjects with published marks</p>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-500">Semester results will appear when marks are published.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">PUBLISHED MARKS</p>
          <CardTitle className="mt-2 text-lg">Subject performance</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {summary?.subjects?.map((subject) => (
            <div key={`${subject.semester}-${subject.subjectId}`} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{subject.subject}</p>
                  <p className="mt-1 text-xs text-slate-500">{subject.code} · Semester {subject.semester} · {subject.credits} credits</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold text-brand-700">
                    {subject.percentage === null ? '—' : `${subject.percentage.toFixed(1)}%`}
                  </p>
                  <p className="text-xs text-slate-500">
                    {subject.grade ? `${subject.grade} · ${subject.gradePoints} points` : 'Grade not configured'}
                  </p>
                </div>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(subject.percentage || 0, 100)}%` }} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {subject.marks.map((mark) => (
                  <span key={mark.id} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">
                    <span className="font-semibold">{assessmentType(mark.category)}</span>
                    {' · '}{mark.label}: {mark.obtained}/{mark.maximum}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function StaffMarks({ role }) {
  const [subjects, setSubjects] = useState([])
  const [subjectId, setSubjectId] = useState('')
  const [students, setStudents] = useState([])
  const [scores, setScores] = useState({})
  const [category, setCategory] = useState('sessional1')
  const [label, setLabel] = useState('')
  const [semester, setSemester] = useState('')
  const [maximum, setMaximum] = useState('')
  const [published, setPublished] = useState(false)
  const [reports, setReports] = useState([])
  const [schemeName, setSchemeName] = useState('')
  const [schemeDepartment, setSchemeDepartment] = useState('')
  const [grades, setGrades] = useState([])
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    portalApi.subjects()
      .then(({ data }) => {
        if (!active) return
        setSubjects(data)
        setSubjectId(data[0]?._id || '')
        setSemester(data[0]?.semester || '')
      })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Unable to load subjects.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!subjectId) return undefined
    let active = true
    Promise.all([
      portalApi.attendanceRoster(subjectId),
      portalApi.marksReports({ subjectId }),
    ])
      .then(([rosterResponse, reportResponse]) => {
        if (!active) return
        setStudents(rosterResponse.data)
        setReports(reportResponse.data)
      })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Unable to load this subject roster.')) })
    return () => { active = false }
  }, [subjectId])

  function updateScore(studentId, value) {
    setScores((current) => ({ ...current, [studentId]: value }))
  }

  async function saveMarks(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    const max = Number(maximum)
    if (!subjectId || !label.trim() || !semester.trim() || !Number.isFinite(max) || max <= 0) {
      setError('Choose a subject and enter a label, semester, and positive maximum mark.')
      return
    }
    const records = Object.entries(scores)
      .filter(([, value]) => value !== '' && value !== undefined)
      .map(([studentId, value]) => ({
        studentId,
        subjectId,
        semester: semester.trim(),
        category,
        label: label.trim(),
        obtained: Number(value),
        maximum: max,
        published,
      }))
    if (!records.length || records.some((record) => !Number.isFinite(record.obtained) || record.obtained < 0 || record.obtained > max)) {
      setError('Enter at least one valid score between zero and the maximum.')
      return
    }
    setSaving(true)
    try {
      const { data } = await portalApi.saveMarks(records)
      setMessage(`Saved marks for ${data.saved} students.`)
      const { data: reportData } = await portalApi.marksReports({ subjectId })
      setReports(reportData)
      setScores({})
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to save marks.'))
    } finally {
      setSaving(false)
    }
  }

  async function createScheme(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    try {
      await portalApi.createGradingScheme({
        name: schemeName,
        department: schemeDepartment,
        grades: grades.map((grade) => ({
          grade: grade.grade,
          minimumPercentage: Number(grade.minimumPercentage),
          gradePoints: Number(grade.gradePoints),
        })),
        active: true,
      })
      setMessage('Grading scale saved and activated.')
      setSchemeName('')
      setGrades([])
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to save the grading scale.'))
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
              <CardTitle className="mt-2 text-lg">Enter marks for a subject</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveMarks} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <SelectField id="marks-subject" label="Subject" value={subjectId} onChange={(event) => {
                    setSubjectId(event.target.value)
                    setStudents([])
                    setScores({})
                    setReports([])
                    const selected = subjects.find((subject) => subject._id === event.target.value)
                    setSemester(selected?.semester || '')
                  }}>
                    {subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.code} · {subject.name}</option>)}
                  </SelectField>
                  <SelectField id="marks-category" label="Assessment type" value={category} onChange={(event) => setCategory(event.target.value)}>
                    <optgroup label="Internal assessments">
                      {INTERNAL_CATEGORIES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </optgroup>
                    <optgroup label="External examination">
                      {EXTERNAL_CATEGORIES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </optgroup>
                  </SelectField>
                  <Input label="Assessment label" value={label} onChange={(event) => setLabel(event.target.value)} maxLength={100} required />
                  <Input label="Semester" value={semester} onChange={(event) => setSemester(event.target.value)} maxLength={20} required />
                  <Input label="Maximum marks" type="number" min="0.01" step="any" value={maximum} onChange={(event) => setMaximum(event.target.value)} required />
                  <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 p-3 text-sm text-slate-700">
                    <input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} className="h-4 w-4 rounded text-brand-600" />
                    Publish marks to students
                  </label>
                </div>
                {students.length ? (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[35rem] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Roll number</th><th className="px-4 py-3">Marks obtained</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {students.map((student) => (
                          <tr key={student._id}>
                            <td className="px-4 py-3 font-medium text-slate-800">{student.name}</td>
                            <td className="px-4 py-3">{student.rollNumber}</td>
                            <td className="px-4 py-3">
                              <Input
                                label={`Marks for ${student.name}`}
                                type="number"
                                min="0"
                                max={maximum || undefined}
                                step="any"
                                value={scores[student._id] ?? ''}
                                onChange={(event) => updateScore(student._id, event.target.value)}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No students match this subject’s roster.</p>}
                <div className="flex justify-end">
                  <Button type="submit" disabled={saving || !students.length}>{saving ? 'Saving marks…' : 'Save marks'}</Button>
                </div>
              </form>
            </CardContent>
          </Card>
          {role === 'admin' && (
            <Card>
              <CardHeader>
                <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">ADMIN CONFIGURATION</p>
                <CardTitle className="mt-2 text-lg">Configure a grading scale</CardTitle>
                <p className="mt-1 text-sm text-slate-500">Use your institution’s thresholds and grade points. This scale replaces the active one for its department.</p>
              </CardHeader>
              <CardContent>
                <form onSubmit={createScheme} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input label="Scale name" value={schemeName} onChange={(event) => setSchemeName(event.target.value)} required maxLength={100} />
                    <Input label="Department (blank for institution-wide)" value={schemeDepartment} onChange={(event) => setSchemeDepartment(event.target.value)} maxLength={100} />
                  </div>
                  <div className="space-y-3">
                    {grades.map((grade, index) => (
                      <div key={`grade-${index}`} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                        <Input label="Grade label" value={grade.grade} onChange={(event) => setGrades((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, grade: event.target.value } : item))} required maxLength={10} />
                        <Input label="Minimum percentage" type="number" min="0" max="100" step="any" value={grade.minimumPercentage} onChange={(event) => setGrades((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, minimumPercentage: event.target.value } : item))} required />
                        <Input label="Grade points" type="number" min="0" max="10" step="any" value={grade.gradePoints} onChange={(event) => setGrades((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, gradePoints: event.target.value } : item))} required />
                        <Button type="button" variant="subtle" className="self-end" onClick={() => setGrades((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove</Button>
                      </div>
                    ))}
                    <Button type="button" variant="secondary" onClick={() => setGrades((current) => [...current, { grade: '', minimumPercentage: '', gradePoints: '' }])}>Add grade rule</Button>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" disabled={!grades.length}>Save grading scale</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">REPORT</p>
              <CardTitle className="mt-2 text-lg">Assessment records</CardTitle>
            </CardHeader>
            <CardContent>
              {reports.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[42rem] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-slate-500">
                      <tr><th className="py-2">Student</th><th>Assessment</th><th>Type</th><th>Score</th><th>Visibility</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reports.slice(0, 100).map((mark) => (
                        <tr key={mark._id}>
                          <td className="py-3">{mark.studentId?.name}<span className="block text-xs text-slate-500">{mark.studentId?.rollNumber}</span></td>
                          <td>{mark.label}</td>
                          <td>{assessmentType(mark.category)} · {assessmentLabel(mark.category)}</td>
                          <td>{mark.obtained}/{mark.maximum}</td>
                          <td>{mark.published ? 'Published' : 'Draft'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-slate-500">No marks entered for this subject yet.</p>}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

export function MarksPage() {
  const { user } = useAuth()
  const [summary, setSummary] = useState(null)
  const [schemes, setSchemes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const isStudent = (user?.role || 'student') === 'student'

  useEffect(() => {
    if (!isStudent) return undefined
    let active = true
    Promise.all([portalApi.marksSummary(), portalApi.gradingSchemes()])
      .then(([summaryResponse, schemesResponse]) => {
        if (!active) return
        setSummary(summaryResponse.data)
        setSchemes(schemesResponse.data)
      })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Unable to load marks.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [isStudent])

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-brand-700">ACADEMICS</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Marks &amp; performance</h1>
        <p className="mt-2 text-sm text-slate-600">
          {isStudent ? 'Review published assessments and results.' : 'Enter, publish, and review subject marks.'}
        </p>
      </header>
      {isStudent
        ? <StudentMarks summary={summary} schemes={schemes} loading={loading} error={error} />
        : <StaffMarks role={user?.role || 'faculty'} />}
    </div>
  )
}
