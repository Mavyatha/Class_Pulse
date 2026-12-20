import { useEffect, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { catalogApi, getApiErrorMessage, portalApi } from '../services/api.js'

const AUDIENCES = [
  { value: 'all', label: 'Everyone' },
  { value: 'department', label: 'Department' },
  { value: 'section', label: 'Section / cohort' },
  { value: 'subject', label: 'Subject' },
]

export function AnnouncementsPage() {
  const { user } = useAuth()
  const isStaff = user?.role === 'admin' || user?.role === 'faculty'
  const [announcements, setAnnouncements] = useState([])
  const [subjects, setSubjects] = useState([])
  const [departments, setDepartments] = useState([])
  const [sectionData, setSectionData] = useState({ key: '', sections: [] })
  const [audience, setAudience] = useState(user?.role === 'faculty' ? 'subject' : 'all')
  const [department, setDepartment] = useState('')
  const [cohort, setCohort] = useState({ year: '', semester: '', section: '' })
  const [draft, setDraft] = useState({ title: '', body: '', subjectId: '', expiresAt: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const sectionKey = `${department}|${cohort.year}|${cohort.semester}`
  const availableSections = sectionData.key === sectionKey ? sectionData.sections : []

  useEffect(() => {
    let active = true
    const requests = [portalApi.announcements()]
    if (isStaff) requests.push(portalApi.subjects())
    if (user?.role === 'admin') requests.push(catalogApi.departments())
    Promise.all(requests)
      .then((responses) => {
        if (!active) return
        setAnnouncements(responses[0].data)
        if (isStaff) setSubjects(responses[1].data)
        if (user?.role === 'admin') setDepartments(responses[2].data)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load announcements.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [isStaff, user?.role])

  useEffect(() => {
    if (audience !== 'section' || !department || !cohort.year || !cohort.semester) {
      return undefined
    }
    let active = true
    catalogApi.sections({ department, year: cohort.year, semester: cohort.semester })
      .then(({ data }) => { if (active) setSectionData({ key: sectionKey, sections: data }) })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load sections.'))
      })
    return () => { active = false }
  }, [audience, department, cohort.year, cohort.semester, sectionKey])

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }))
    setError('')
    setMessage('')
  }

  async function publish(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    const payload = {
      ...draft,
      audience,
      ...(audience === 'department' || audience === 'section' ? { department } : {}),
      ...(audience === 'section' ? cohort : {}),
      ...(audience === 'subject' ? { subjectId: draft.subjectId } : {}),
      expiresAt: draft.expiresAt ? new Date(draft.expiresAt).toISOString() : '',
    }
    try {
      const { data } = await portalApi.createAnnouncement(payload)
      setAnnouncements((current) => [data, ...current])
      setDraft({ title: '', body: '', subjectId: '', expiresAt: '' })
      setCohort((current) => ({ ...current, section: '' }))
      setMessage('Announcement published and notifications sent.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to publish this announcement.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading announcements…</p>

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-brand-700">CAMPUS UPDATES</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Announcements</h1>
        <p className="mt-2 text-sm text-slate-600">Notices are scoped to your department, cohort, or assigned subjects.</p>
      </header>
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="success">{message}</MessageBox>}

      {isStaff && (
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">STAFF TOOLS</p>
            <CardTitle className="mt-2 text-lg">Publish an announcement</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={publish} className="grid gap-4 md:grid-cols-2">
              <Input label="Title" value={draft.title} onChange={(event) => updateDraft('title', event.target.value)} required maxLength={160} />
              {user?.role === 'admin' ? (
                <SelectField id="announcement-audience" label="Audience" value={audience} onChange={(event) => setAudience(event.target.value)}>
                  {AUDIENCES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </SelectField>
              ) : (
                <SelectField id="announcement-subject" label="Assigned subject" value={draft.subjectId} onChange={(event) => updateDraft('subjectId', event.target.value)} required>
                  <option value="">Select a subject</option>
                  {subjects.filter((subject) => subject.active).map((subject) => <option key={subject._id} value={subject._id}>{subject.code} · {subject.name}</option>)}
                </SelectField>
              )}
              {(audience === 'department' || audience === 'section') && (
                <SelectField id="announcement-department" label="Department" value={department} onChange={(event) => setDepartment(event.target.value)} required>
                  <option value="">Select a department</option>
                  {departments.map((item) => <option key={item._id} value={item.name}>{item.name}</option>)}
                </SelectField>
              )}
              {audience === 'section' && (
                <>
                  <Input label="Year" value={cohort.year} onChange={(event) => setCohort((current) => ({ ...current, year: event.target.value, section: '' }))} required maxLength={20} />
                  <Input label="Semester" value={cohort.semester} onChange={(event) => setCohort((current) => ({ ...current, semester: event.target.value, section: '' }))} required maxLength={20} />
                  <SelectField id="announcement-section" label="Section" value={cohort.section} onChange={(event) => setCohort((current) => ({ ...current, section: event.target.value }))} required>
                    <option value="">Select a section</option>
                    {availableSections.map((item) => <option key={item._id} value={item.name}>{item.name}</option>)}
                  </SelectField>
                </>
              )}
              {audience === 'subject' && user?.role === 'admin' && (
                <SelectField id="announcement-subject" label="Subject" value={draft.subjectId} onChange={(event) => updateDraft('subjectId', event.target.value)} required>
                  <option value="">Select a subject</option>
                  {subjects.filter((subject) => subject.active).map((subject) => <option key={subject._id} value={subject._id}>{subject.code} · {subject.name}</option>)}
                </SelectField>
              )}
              <Input label="Expiry (optional)" type="datetime-local" value={draft.expiresAt} onChange={(event) => updateDraft('expiresAt', event.target.value)} />
              <label className="text-sm font-medium text-slate-700 md:col-span-2">
                Announcement
                <textarea
                  value={draft.body}
                  onChange={(event) => updateDraft('body', event.target.value)}
                  required
                  maxLength={10000}
                  rows={5}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
                />
              </label>
              <Button type="submit" disabled={saving}>{saving ? 'Publishing…' : 'Publish announcement'}</Button>
            </form>
          </CardContent>
        </Card>
      )}

      <section className="space-y-4" aria-label="Recent announcements">
        {announcements.length ? announcements.map((announcement) => (
          <Card key={announcement._id}>
            <CardContent className="p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">{announcement.title}</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {announcement.publishedBy?.name || 'College'} · {new Date(announcement.publishedAt).toLocaleString()}
                    {announcement.subjectId?.name ? ` · ${announcement.subjectId.name}` : ''}
                    {announcement.audience === 'section' ? ` · ${announcement.department}, ${announcement.section} · Year ${announcement.year}, semester ${announcement.semester}` : ''}
                  </p>
                </div>
                <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold capitalize text-brand-700">{announcement.audience}</span>
              </div>
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">{announcement.body}</p>
              {announcement.expiresAt && <p className="mt-3 text-xs text-slate-500">Expires {new Date(announcement.expiresAt).toLocaleString()}</p>}
            </CardContent>
          </Card>
        )) : (
          <Card><CardContent className="p-8 text-center">
            <p className="font-semibold text-slate-800">No announcements yet</p>
            <p className="mt-1 text-sm text-slate-500">Relevant college notices will appear here.</p>
          </CardContent></Card>
        )}
      </section>
    </div>
  )
}
