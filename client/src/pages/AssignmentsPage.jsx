import { useEffect, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { getApiErrorMessage, portalApi } from '../services/api.js'

const ACCEPTED_FILES = '.pdf,.doc,.docx,.rtf,.txt'

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function StudentAssignments({ assignments, loading, error, reload }) {
  const [now] = useState(() => Date.now())
  const [files, setFiles] = useState({})
  const [uploading, setUploading] = useState('')
  const [message, setMessage] = useState('')

  async function submit(assignmentId) {
    const file = files[assignmentId]
    if (!file) {
      setMessage('Choose a file before submitting.')
      return
    }
    setUploading(assignmentId)
    setMessage('')
    try {
      await portalApi.submitAssignment(assignmentId, file)
      setFiles((current) => ({ ...current, [assignmentId]: null }))
      setMessage('Assignment submitted successfully.')
      await reload()
    } catch (requestError) {
      setMessage(getApiErrorMessage(requestError, 'Unable to submit the assignment.'))
    } finally {
      setUploading('')
    }
  }

  async function downloadReference(assignmentId, fileId) {
    try {
      const { data } = await portalApi.downloadAssignmentReference(assignmentId, fileId)
      downloadBlob(data, `classPulse-reference-${fileId}`)
    } catch (requestError) {
      setMessage(getApiErrorMessage(requestError, 'Unable to download this reference file.'))
    }
  }

  if (loading) return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading assignments…</p>

  return (
    <div className="space-y-5">
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="info">{message}</MessageBox>}
      {!assignments.length && <MessageBox variant="info">No assignments have been published for your cohort.</MessageBox>}
      {assignments.map((assignment) => {
        const dueDate = new Date(assignment.dueAt)
        const submission = assignment.submission
        const overdue = !submission && dueDate.getTime() < now
        const late = submission && new Date(submission.submittedAt) > dueDate
        const resubmissionAllowed = assignment.allowResubmission === true
        return (
          <Card key={assignment._id}>
            <CardHeader className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
                  {assignment.subjectId?.code} · {assignment.subjectId?.name}
                </p>
                <CardTitle className="mt-2 text-lg">{assignment.title}</CardTitle>
                <p className="mt-1 text-sm text-slate-500">
                  {assignment.createdBy?.name ? `Faculty: ${assignment.createdBy.name} · ` : ''}
                  Due {dueDate.toLocaleString()}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${overdue ? 'bg-rose-50 text-rose-700' : submission ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                {overdue ? 'Overdue' : submission ? (late ? 'Submitted late' : 'Submitted') : 'Pending'}
              </span>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{assignment.description}</p>
              {assignment.instructions && (
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Instructions</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{assignment.instructions}</p>
                </div>
              )}
              <p className="text-xs text-slate-500">Maximum marks: {assignment.maximumMarks}</p>
              {assignment.referenceFileIds?.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {assignment.referenceFileIds.map((fileId) => (
                    <Button key={fileId} type="button" variant="secondary" size="sm" onClick={() => downloadReference(assignment._id, fileId)}>
                      Download reference
                    </Button>
                  ))}
                </div>
              )}
              {submission && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <p className="text-sm font-semibold text-slate-900">
                    Submitted {new Date(submission.submittedAt).toLocaleString()} · version {submission.version}
                  </p>
                  {submission.marks !== null && submission.marks !== undefined ? (
                    <p className="mt-2 text-sm text-slate-700">Marks: <strong>{submission.marks}/{assignment.maximumMarks}</strong></p>
                  ) : <p className="mt-2 text-sm text-slate-600">Awaiting faculty evaluation.</p>}
                  {submission.feedback && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{submission.feedback}</p>}
                </div>
              )}
              {(!submission || resubmissionAllowed) && (
                <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-end">
                  <label className="flex-1 text-sm font-medium text-slate-700">
                    {submission ? 'Upload a resubmission' : 'Upload your submission'} (PDF, DOC, DOCX, RTF or TXT)
                    <input
                      type="file"
                      accept={ACCEPTED_FILES}
                      className="mt-2 block w-full rounded-lg border border-slate-300 p-2 text-sm"
                      onChange={(event) => setFiles((current) => ({ ...current, [assignment._id]: event.target.files?.[0] || null }))}
                    />
                  </label>
                  <Button type="button" onClick={() => submit(assignment._id)} disabled={uploading === assignment._id}>
                    {uploading === assignment._id ? 'Uploading…' : submission ? 'Resubmit' : 'Submit assignment'}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

function StaffAssignments({ role }) {
  const [subjects, setSubjects] = useState([])
  const [assignments, setAssignments] = useState([])
  const [subjectId, setSubjectId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [instructions, setInstructions] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [maximumMarks, setMaximumMarks] = useState('')
  const [allowResubmission, setAllowResubmission] = useState(false)
  const [published, setPublished] = useState(true)
  const [reference, setReference] = useState(null)
  const [selectedAssignment, setSelectedAssignment] = useState('')
  const [submissions, setSubmissions] = useState([])
  const [evaluations, setEvaluations] = useState({})
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function reload() {
    const { data } = await portalApi.assignments()
    setAssignments(data)
  }

  useEffect(() => {
    let active = true
    Promise.all([portalApi.subjects(), portalApi.assignments()])
      .then(([subjectResponse, assignmentResponse]) => {
        if (!active) return
        setSubjects(subjectResponse.data)
        setSubjectId(subjectResponse.data[0]?._id || '')
        setAssignments(assignmentResponse.data)
      })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Unable to load assignments.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedAssignment) return undefined
    let active = true
    portalApi.assignmentSubmissions(selectedAssignment)
      .then(({ data }) => { if (active) setSubmissions(data) })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Unable to load submissions.')) })
    return () => { active = false }
  }, [selectedAssignment])

  async function createAssignment(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSaving(true)
    let createdAssignment = false
    let referenceUploadFailed = false
    try {
      const { data: assignment } = await portalApi.createAssignment({
        subjectId,
        title,
        description,
        instructions,
        dueAt,
        maximumMarks: Number(maximumMarks),
        allowResubmission,
        published,
      })
      createdAssignment = true
      setTitle('')
      setDescription('')
      setInstructions('')
      setDueAt('')
      setMaximumMarks('')
      if (reference) {
        try {
          await portalApi.uploadAssignmentReference(assignment._id, reference)
        } catch (requestError) {
          referenceUploadFailed = true
          setError(`Assignment created, but the reference upload failed: ${getApiErrorMessage(requestError, 'retry the reference upload')}`)
        }
      }
      setReference(null)
      if (!referenceUploadFailed) setMessage('Assignment created.')
      await reload()
    } catch (requestError) {
      if (!createdAssignment) {
        setError(getApiErrorMessage(requestError, 'Unable to create the assignment.'))
      }
    } finally {
      setSaving(false)
    }
  }

  async function evaluate(submissionId) {
    setError('')
    setMessage('')
    const evaluation = evaluations[submissionId] || {}
    try {
      await portalApi.evaluateSubmission(submissionId, {
        marks: Number(evaluation.marks),
        feedback: evaluation.feedback || '',
      })
      setMessage('Submission evaluated.')
      const { data } = await portalApi.assignmentSubmissions(selectedAssignment)
      setSubmissions(data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to evaluate this submission.'))
    }
  }

  async function downloadSubmission(submissionId) {
    try {
      const { data } = await portalApi.downloadSubmission(submissionId)
      downloadBlob(data, `classPulse-submission-${submissionId}`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to download the submission.'))
    }
  }

  if (loading) return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading assignment workspace…</p>

  return (
    <div className="space-y-6">
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="success">{message}</MessageBox>}
      {!subjects.length ? (
        <MessageBox variant="info">No subjects are assigned. An administrator must create a subject and assign its faculty.</MessageBox>
      ) : (
        <>
          <Card>
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">{role.toUpperCase()} WORKSPACE</p>
              <CardTitle className="mt-2 text-lg">Create an assignment</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={createAssignment} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField id="assignment-subject" label="Subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)} required>
                    {subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.code} · {subject.name}</option>)}
                  </SelectField>
                  <Input label="Assignment title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required />
                  <Input label="Deadline" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} required />
                  <Input label="Maximum marks" type="number" min="0.01" step="any" value={maximumMarks} onChange={(event) => setMaximumMarks(event.target.value)} required />
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  Description
                  <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={10000} required rows={4} className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Instructions (optional)
                  <textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} maxLength={10000} rows={3} className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={allowResubmission} onChange={(event) => setAllowResubmission(event.target.checked)} className="h-4 w-4 rounded text-brand-600" />
                    Permit resubmission
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} className="h-4 w-4 rounded text-brand-600" />
                    Publish immediately
                  </label>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  Reference file (optional; PDF, DOC, DOCX, RTF or TXT)
                  <input type="file" accept={ACCEPTED_FILES} onChange={(event) => setReference(event.target.files?.[0] || null)} className="mt-2 block w-full rounded-lg border border-slate-300 p-2 text-sm" />
                </label>
                <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create assignment'}</Button></div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">TRACKING</p>
              <CardTitle className="mt-2 text-lg">Assignments and submissions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {assignments.length ? assignments.map((assignment) => (
                <button
                  key={assignment._id}
                  type="button"
                  onClick={() => {
                    setSelectedAssignment(assignment._id)
                    setSubmissions([])
                  }}
                  className={`flex w-full flex-col gap-2 rounded-xl border p-4 text-left sm:flex-row sm:items-center sm:justify-between ${selectedAssignment === assignment._id ? 'border-brand-300 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">{assignment.title}</span>
                    <span className="mt-1 block text-xs text-slate-500">{assignment.subjectId?.code} · due {new Date(assignment.dueAt).toLocaleString()}</span>
                  </span>
                  <span className="text-xs font-medium text-slate-600">
                    {assignment.submissionCount || 0} submitted · {assignment.pendingCount || 0} pending · {assignment.published ? 'Published' : 'Draft'}
                  </span>
                </button>
              )) : <p className="text-sm text-slate-500">No assignments created yet.</p>}
            </CardContent>
          </Card>

          {selectedAssignment && (
            <Card>
              <CardHeader>
                <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">EVALUATION</p>
                <CardTitle className="mt-2 text-lg">Student submissions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {submissions.length ? submissions.map((submission) => (
                  <div key={submission._id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{submission.studentId?.name} · {submission.studentId?.rollNumber}</p>
                        <p className="mt-1 text-xs text-slate-500">Submitted {new Date(submission.submittedAt).toLocaleString()} · version {submission.version}</p>
                      </div>
                      <Button type="button" variant="secondary" size="sm" onClick={() => downloadSubmission(submission._id)}>Download submission</Button>
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
                      <Input
                        label="Marks"
                        type="number"
                        min="0"
                        max={assignments.find((item) => item._id === selectedAssignment)?.maximumMarks}
                        step="any"
                        value={evaluations[submission._id]?.marks ?? (submission.marks ?? '')}
                        onChange={(event) => setEvaluations((current) => ({ ...current, [submission._id]: { ...current[submission._id], marks: event.target.value } }))}
                      />
                      <Input
                        label="Feedback"
                        value={evaluations[submission._id]?.feedback ?? submission.feedback ?? ''}
                        onChange={(event) => setEvaluations((current) => ({ ...current, [submission._id]: { ...current[submission._id], feedback: event.target.value } }))}
                        maxLength={5000}
                      />
                      <Button type="button" size="sm" onClick={() => evaluate(submission._id)}>Save evaluation</Button>
                    </div>
                  </div>
                )) : <p className="text-sm text-slate-500">No students have submitted this assignment yet.</p>}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}

export function AssignmentsPage() {
  const { user } = useAuth()
  const role = user?.role || 'student'
  const isStudent = role === 'student'
  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function reload() {
    try {
      const { data } = await portalApi.assignments()
      setAssignments(data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to reload assignments.'))
    }
  }

  useEffect(() => {
    let active = true
    portalApi.assignments()
      .then(({ data }) => { if (active) setAssignments(data) })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Unable to load assignments.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-brand-700">COURSEWORK</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Assignments</h1>
        <p className="mt-2 text-sm text-slate-600">
          {isStudent ? 'Review deadlines, submit work, and read faculty feedback.' : 'Create coursework, track submissions, and evaluate student work.'}
        </p>
      </header>
      {isStudent
        ? <StudentAssignments assignments={assignments} loading={loading} error={error} reload={reload} />
        : <StaffAssignments role={role} />}
    </div>
  )
}
