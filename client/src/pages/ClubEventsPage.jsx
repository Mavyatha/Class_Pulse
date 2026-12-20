import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { clubApi, getApiErrorMessage } from '../services/api.js'

const emptyEvent = {
  clubId: '',
  title: '',
  description: '',
  startsAt: '',
  venue: '',
  registrationDeadline: '',
  capacity: '',
  registrationLink: '',
  status: 'draft',
}

function toLocalDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

function eventDate(value) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

export function ClubEventsPage() {
  const { user } = useAuth()
  const isManager = user?.role === 'admin' || user?.role === 'clubCoordinator'
  const isStudent = user?.role === 'student'
  const [events, setEvents] = useState([])
  const [managedClubs, setManagedClubs] = useState([])
  const [registrations, setRegistrations] = useState([])
  const [form, setForm] = useState(emptyEvent)
  const [editingEventId, setEditingEventId] = useState('')
  const [rosterEventId, setRosterEventId] = useState('')
  const [roster, setRoster] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [now, setNow] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadData = useCallback(async () => {
    const [eventsResponse, managedResponse, registrationsResponse] = await Promise.all([
      clubApi.events(),
      isManager ? clubApi.managedClubs() : Promise.resolve({ data: [] }),
      isStudent ? clubApi.myRegistrations() : Promise.resolve({ data: [] }),
    ])
    setEvents(eventsResponse.data)
    setManagedClubs(managedResponse.data)
    setRegistrations(registrationsResponse.data)
    setForm((current) => current.clubId || !managedResponse.data.length
      ? current
      : { ...current, clubId: managedResponse.data[0].id })
  }, [isManager, isStudent])

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        await loadData()
      } catch (requestError) {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load events.'))
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [loadData])

  useEffect(() => {
    const updateTime = () => setNow(Date.now())
    updateTime()
    const timer = window.setInterval(updateTime, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  function resetForm() {
    setEditingEventId('')
    setForm({
      ...emptyEvent,
      clubId: managedClubs[0]?.id || '',
    })
  }

  function editEvent(event) {
    setEditingEventId(event.id)
    setForm({
      clubId: event.clubId,
      title: event.title,
      description: event.description,
      startsAt: toLocalDateTime(event.startsAt),
      venue: event.venue,
      registrationDeadline: toLocalDateTime(event.registrationDeadline),
      capacity: event.capacity ?? '',
      registrationLink: event.registrationLink || '',
      status: event.status,
    })
    setError('')
    setMessage('')
  }

  async function saveEvent(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const payload = {
        ...form,
        startsAt: new Date(form.startsAt).toISOString(),
        registrationDeadline: new Date(form.registrationDeadline).toISOString(),
        capacity: form.capacity === '' ? null : Number(form.capacity),
      }
      if (editingEventId) {
        delete payload.clubId
        await clubApi.updateEvent(editingEventId, payload)
        setMessage('Event updated.')
      } else {
        await clubApi.createEvent(payload)
        setMessage(form.status === 'published' ? 'Event published and email notices queued.' : 'Event saved as a draft.')
      }
      resetForm()
      await loadData()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to save this event.'))
    } finally {
      setSaving(false)
    }
  }

  async function publishEvent(event) {
    setError('')
    setMessage('')
    try {
      await clubApi.updateEvent(event.id, { status: 'published' })
      setMessage('Event published. Student email notices have been queued.')
      await loadData()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to publish this event.'))
    }
  }

  async function deleteEvent(event) {
    if (!window.confirm(`Delete “${event.title}”? Published event history will be retained.`)) return
    setError('')
    setMessage('')
    try {
      await clubApi.deleteEvent(event.id)
      setMessage('Event deleted.')
      await loadData()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to delete this event.'))
    }
  }

  async function updateRegistration(event) {
    setError('')
    setMessage('')
    try {
      if (event.registrationStatus === 'registered') {
        await clubApi.cancelEventRegistration(event.id)
        setMessage('Your event registration was cancelled.')
      } else {
        await clubApi.registerForEvent(event.id)
        setMessage('You are registered for this event.')
      }
      await loadData()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update your registration.'))
    }
  }

  async function showRoster(eventId) {
    if (rosterEventId === eventId) {
      setRosterEventId('')
      setRoster([])
      return
    }
    setError('')
    try {
      const response = await clubApi.eventRegistrations(eventId)
      setRoster(response.data)
      setRosterEventId(eventId)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to load event registrations.'))
    }
  }

  async function setAttendance(eventId, studentId, attended) {
    setError('')
    try {
      await clubApi.setEventAttendance(eventId, studentId, attended)
      const response = await clubApi.eventRegistrations(eventId)
      setRoster(response.data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update event attendance.'))
    }
  }

  const managedClubIds = new Set(managedClubs.map((club) => club.id))
  const canManageEvent = (event) => user?.role === 'admin' || managedClubIds.has(event.clubId)
  const upcomingRegistrations = registrations.filter((item) =>
    item.status === 'registered' && !item.event.deleted &&
    (now === null || new Date(item.event.startsAt).getTime() >= now),
  )
  const history = registrations.filter((item) =>
    item.status !== 'registered' || item.event.deleted ||
    (now !== null && new Date(item.event.startsAt).getTime() < now),
  )

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600">
          CAMPUS CALENDAR
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">Club Events</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Explore published events, register for upcoming activities, and review your participation history.
        </p>
      </header>

      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="success">{message}</MessageBox>}

      {isManager && (
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
              {editingEventId ? 'EDIT EVENT' : 'EVENT MANAGEMENT'}
            </p>
            <CardTitle className="mt-2 text-lg">{editingEventId ? 'Update event details' : 'Create an event'}</CardTitle>
            <p className="mt-1 text-sm text-slate-500">Drafts do not send email. Publishing queues one notification per student.</p>
          </CardHeader>
          <CardContent>
            {managedClubs.length ? (
              <form className="grid gap-4 md:grid-cols-2" onSubmit={saveEvent}>
                <label className="block text-sm font-medium text-slate-700">
                  Club
                  <select
                    required
                    disabled={Boolean(editingEventId)}
                    value={form.clubId}
                    onChange={(event) => setForm({ ...form, clubId: event.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100"
                  >
                    {managedClubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}
                  </select>
                </label>
                <Input
                  label="Event title"
                  required
                  maxLength={160}
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                />
                <Input
                  label="Date and time"
                  type="datetime-local"
                  required
                  value={form.startsAt}
                  onChange={(event) => setForm({ ...form, startsAt: event.target.value })}
                />
                <Input
                  label="Venue"
                  required
                  maxLength={200}
                  value={form.venue}
                  onChange={(event) => setForm({ ...form, venue: event.target.value })}
                />
                <Input
                  label="Registration deadline"
                  type="datetime-local"
                  required
                  value={form.registrationDeadline}
                  onChange={(event) => setForm({ ...form, registrationDeadline: event.target.value })}
                />
                <Input
                  label="Capacity (optional)"
                  type="number"
                  min="1"
                  max="100000"
                  step="1"
                  value={form.capacity}
                  onChange={(event) => setForm({ ...form, capacity: event.target.value })}
                />
                <Input
                  label="Registration link (optional)"
                  type="url"
                  maxLength={2048}
                  value={form.registrationLink}
                  onChange={(event) => setForm({ ...form, registrationLink: event.target.value })}
                />
                <label className="block text-sm font-medium text-slate-700">
                  Status
                  {editingEventId ? (
                    <span className="mt-1.5 block rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm capitalize text-slate-600">
                      {form.status}
                    </span>
                  ) : (
                    <select
                      value={form.status}
                      onChange={(event) => setForm({ ...form, status: event.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
                    >
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                    </select>
                  )}
                </label>
                <label className="block text-sm font-medium text-slate-700 md:col-span-2">
                  Description
                  <textarea
                    required
                    maxLength={10000}
                    rows={4}
                    value={form.description}
                    onChange={(event) => setForm({ ...form, description: event.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
                  />
                </label>
                <div className="flex flex-wrap gap-3 md:col-span-2">
                  <Button type="submit" disabled={saving}>
                    {saving ? 'Saving…' : editingEventId ? 'Save changes' : form.status === 'published' ? 'Publish event' : 'Save draft'}
                  </Button>
                  {editingEventId && (
                    <Button type="button" variant="secondary" onClick={resetForm}>Cancel editing</Button>
                  )}
                </div>
              </form>
            ) : (
              <p className="text-sm text-slate-500">Create a club first to start managing events.</p>
            )}
          </CardContent>
        </Card>
      )}

      {isStudent && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Your upcoming registrations</h2>
          {upcomingRegistrations.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {upcomingRegistrations.map((item) => (
                <Card key={item.id}>
                  <CardContent>
                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{item.event.club?.name}</p>
                    <h3 className="mt-1 font-semibold text-slate-900">{item.event.title}</h3>
                    <p className="mt-2 text-sm text-slate-600">{eventDate(item.event.startsAt)} · {item.event.venue}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card><CardContent><p className="text-sm text-slate-500">You have no upcoming event registrations.</p></CardContent></Card>
          )}
        </section>
      )}

      <section>
        <div className="mb-3">
          <h2 className="text-lg font-semibold text-slate-900">
            {isManager ? 'Club events' : 'Published events'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">Registration, venue, and deadline information for campus activities.</p>
        </div>
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500" role="status">Loading events…</p>
        ) : events.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {events.map((event) => (
              <Card key={event.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{event.clubName}</p>
                      <CardTitle className="mt-1">{event.title}</CardTitle>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${event.status === 'published' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {event.status}
                    </span>
                  </div>
                  <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{event.description}</p>
                </CardHeader>
                <CardContent>
                  <dl className="grid gap-2 text-sm sm:grid-cols-2">
                    <div><dt className="text-xs text-slate-500">Date and time</dt><dd className="mt-0.5 font-medium">{eventDate(event.startsAt)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Venue</dt><dd className="mt-0.5 font-medium">{event.venue}</dd></div>
                    <div><dt className="text-xs text-slate-500">Registration deadline</dt><dd className="mt-0.5 font-medium">{eventDate(event.registrationDeadline)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Registrations</dt><dd className="mt-0.5 font-medium">{event.registeredCount}{event.capacity ? ` / ${event.capacity}` : ''}</dd></div>
                  </dl>
                  {event.registrationLink && (
                    <a
                      href={event.registrationLink}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-block text-sm font-medium text-brand-700 underline"
                    >
                      Open registration link
                    </a>
                  )}
                  {event.emailDelivery && (
                    <p className="mt-3 text-xs text-slate-500" role="status">
                      Email delivery: {event.emailDelivery.status.replaceAll('_', ' ')} · {event.emailDelivery.sent} sent · {event.emailDelivery.failed} failed
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {isStudent && event.status === 'published' && (
                      <Button
                        type="button"
                        size="sm"
                        variant={event.registrationStatus === 'registered' ? 'secondary' : 'primary'}
                        disabled={
                          now !== null &&
                          event.registrationStatus !== 'registered' &&
                          (new Date(event.registrationDeadline).getTime() <= now ||
                            new Date(event.startsAt).getTime() <= now ||
                            (event.capacity !== null && event.registeredCount >= event.capacity))
                        }
                        onClick={() => updateRegistration(event)}
                      >
                        {event.registrationStatus === 'registered'
                          ? 'Cancel registration'
                          : event.registrationStatus === 'cancelled'
                            ? 'Register again'
                            : 'Register'}
                      </Button>
                    )}
                    {canManageEvent(event) && (
                      <>
                        <Button type="button" size="sm" variant="secondary" onClick={() => editEvent(event)}>
                          Edit
                        </Button>
                        {event.status === 'draft' && (
                          <Button type="button" size="sm" onClick={() => publishEvent(event)}>Publish</Button>
                        )}
                        <Button type="button" size="sm" variant="secondary" onClick={() => showRoster(event.id)}>
                          {rosterEventId === event.id ? 'Hide registrations' : 'Registrations & attendance'}
                        </Button>
                        <Button type="button" size="sm" variant="secondary" onClick={() => deleteEvent(event)}>
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                  {rosterEventId === event.id && (
                    <div className="mt-4 border-t border-slate-100 pt-4">
                      <h3 className="text-sm font-semibold text-slate-800">Event registrations</h3>
                      {roster.length ? (
                        <ul className="mt-2 divide-y divide-slate-100">
                          {roster.map((registration) => (
                            <li key={registration.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                              <span>
                                {registration.student?.name || 'Student'} · {registration.student?.rollNumber || 'No ID'}
                                <span className="ml-2 text-xs capitalize text-slate-500">{registration.status}</span>
                              </span>
                              {registration.status === 'registered' && (
                                <label className="flex items-center gap-2 text-xs text-slate-600">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(registration.attendedAt)}
                                    onChange={(change) => setAttendance(event.id, registration.student.id, change.target.checked)}
                                  />
                                  Attended
                                </label>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-slate-500">No registrations yet.</p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card><CardContent><p className="text-sm text-slate-500">No published events yet.</p></CardContent></Card>
        )}
      </section>

      {isStudent && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Event history</h2>
          {history.length ? (
            <Card>
              <ul className="divide-y divide-slate-100 px-5 sm:px-6">
                {history.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div>
                      <p className="font-medium text-slate-900">{item.event.title}</p>
                      <p className="mt-1 text-sm text-slate-500">{item.event.club?.name} · {eventDate(item.event.startsAt)}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-600">
                      {item.event.deleted ? 'event deleted' : item.status.replaceAll('_', ' ')}
                      {item.attendedAt ? ' · attended' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <Card><CardContent><p className="text-sm text-slate-500">Your registered event history will appear here.</p></CardContent></Card>
          )}
        </section>
      )}
    </div>
  )
}
