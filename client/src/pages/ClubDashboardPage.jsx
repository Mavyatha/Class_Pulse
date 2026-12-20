import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { clubApi, getApiErrorMessage, portalApi } from '../services/api.js'

const emptyClub = { name: '', description: '', logoUrl: '', coordinatorId: '' }

export function ClubDashboardPage() {
  const { user } = useAuth()
  const isManager = user?.role === 'admin' || user?.role === 'clubCoordinator'
  const [clubs, setClubs] = useState([])
  const [managedClubs, setManagedClubs] = useState([])
  const [coordinators, setCoordinators] = useState([])
  const [form, setForm] = useState(emptyClub)
  const [editingClubId, setEditingClubId] = useState('')
  const [analytics, setAnalytics] = useState(null)
  const [analyticsClubId, setAnalyticsClubId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadClubs = useCallback(async () => {
    const [clubsResponse, managedResponse, coordinatorResponse] = await Promise.all([
      clubApi.clubs(),
      isManager ? clubApi.managedClubs() : Promise.resolve({ data: [] }),
      user?.role === 'admin' ? portalApi.users('clubCoordinator') : Promise.resolve({ data: [] }),
    ])
    setClubs(clubsResponse.data)
    setManagedClubs(managedResponse.data)
    setCoordinators(coordinatorResponse.data)
  }, [isManager, user?.role])

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        await loadClubs()
      } catch (requestError) {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load clubs.'))
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [loadClubs])

  function startEditing(club) {
    setEditingClubId(club.id)
    setForm({
      name: club.name,
      description: club.description,
      logoUrl: club.logoUrl || '',
      coordinatorId: club.coordinatorId || '',
    })
    setMessage('')
    setError('')
  }

  function resetForm() {
    setEditingClubId('')
    setForm(emptyClub)
  }

  async function saveClub(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const payload = {
        name: form.name,
        description: form.description,
        logoUrl: form.logoUrl,
      }
      if (user?.role === 'admin' && form.coordinatorId) {
        payload.coordinatorId = form.coordinatorId
      }
      if (editingClubId) {
        await clubApi.updateClub(editingClubId, payload)
        setMessage('Club details updated.')
      } else {
        await clubApi.createClub(payload)
        setMessage('Club created.')
      }
      resetForm()
      await loadClubs()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to save this club.'))
    } finally {
      setSaving(false)
    }
  }

  async function toggleMembership(club) {
    setError('')
    setMessage('')
    try {
      if (club.isMember) {
        await clubApi.leaveClub(club.id)
        setMessage(`You left ${club.name}.`)
      } else {
        await clubApi.joinClub(club.id)
        setMessage(`You joined ${club.name}.`)
      }
      await loadClubs()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update your club membership.'))
    }
  }

  async function archiveClub(club) {
    if (!window.confirm(`Archive ${club.name}? It will no longer appear in the club directory.`)) return
    setError('')
    setMessage('')
    try {
      await clubApi.archiveClub(club.id)
      setMessage(`${club.name} was archived.`)
      await loadClubs()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to archive this club.'))
    }
  }

  async function loadAnalytics(clubId) {
    setAnalytics(null)
    setAnalyticsClubId(clubId)
    setError('')
    try {
      const response = await clubApi.analytics(clubId)
      setAnalytics(response.data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to load club analytics.'))
    }
  }

  const managedIds = new Set(managedClubs.map((club) => club.id))

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600">
          CAMPUS COMMUNITY
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
          Club Dashboard
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Discover student clubs, connect with members, and keep up with campus activities.
        </p>
      </header>

      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="success">{message}</MessageBox>}

      {isManager && (
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
              {editingClubId ? 'UPDATE CLUB' : 'CLUB MANAGEMENT'}
            </p>
            <CardTitle className="mt-2 text-lg">
              {editingClubId ? 'Edit club details' : 'Create a club'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4 md:grid-cols-2" onSubmit={saveClub}>
              <Input
                label="Club name"
                required
                maxLength={120}
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
              <Input
                label="Logo URL (optional)"
                type="url"
                maxLength={2048}
                placeholder="https://example.edu/club-logo.png"
                value={form.logoUrl}
                onChange={(event) => setForm({ ...form, logoUrl: event.target.value })}
              />
              {user?.role === 'admin' && (
                <label className="block text-sm font-medium text-slate-700">
                  Club coordinator
                  <select
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
                    value={form.coordinatorId}
                    onChange={(event) => setForm({ ...form, coordinatorId: event.target.value })}
                  >
                    <option value="">Assign to me</option>
                    {coordinators.map((coordinator) => (
                      <option key={coordinator.id} value={coordinator.id}>
                        {coordinator.name} ({coordinator.department || 'No department'})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-sm font-medium text-slate-700 md:col-span-2">
                Description
                <textarea
                  required
                  maxLength={5000}
                  rows={4}
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
                />
              </label>
              <div className="flex flex-wrap gap-3 md:col-span-2">
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving…' : editingClubId ? 'Save changes' : 'Create club'}
                </Button>
                {editingClubId && (
                  <Button type="button" variant="secondary" onClick={resetForm}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {isManager && (
        <section>
          <div className="mb-3 flex items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Managed clubs</h2>
              <p className="mt-1 text-sm text-slate-500">Membership, event, and participation totals.</p>
            </div>
          </div>
          {managedClubs.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {managedClubs.map((club) => (
                <Card key={club.id}>
                  <CardContent>
                    <h3 className="font-semibold text-slate-900">{club.name}</h3>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Members</p>
                        <p className="mt-1 text-lg font-semibold">{club.memberCount}</p>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Events</p>
                        <p className="mt-1 text-lg font-semibold">{club.eventCount}</p>
                      </div>
                    </div>
                    {analyticsClubId === club.id && analytics && (
                      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                        <div className="rounded-xl bg-brand-50 p-3">
                          <p className="text-xs text-brand-700">Registrations</p>
                          <p className="mt-1 text-lg font-semibold text-brand-900">{analytics.eventRegistrations}</p>
                        </div>
                        <div className="rounded-xl bg-brand-50 p-3">
                          <p className="text-xs text-brand-700">Participation</p>
                          <p className="mt-1 text-lg font-semibold text-brand-900">{analytics.eventParticipation}</p>
                        </div>
                      </div>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => startEditing(club)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => loadAnalytics(club.id)}
                      >
                        {analyticsClubId === club.id && analytics ? 'Refresh analytics' : 'View analytics'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => archiveClub(club)}
                      >
                        Archive
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card><CardContent><p className="text-sm text-slate-500">You do not manage any active clubs yet.</p></CardContent></Card>
          )}
        </section>
      )}

      <section>
        <div className="mb-3">
          <h2 className="text-lg font-semibold text-slate-900">Explore clubs</h2>
          <p className="mt-1 text-sm text-slate-500">Club coordinators and student contact details are kept private.</p>
        </div>
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500" role="status">Loading clubs…</p>
        ) : clubs.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {clubs.map((club) => (
              <Card key={club.id}>
                {club.logoUrl && (
                  <img
                    src={club.logoUrl}
                    alt={`${club.name} logo`}
                    loading="lazy"
                    className="h-40 w-full rounded-t-2xl object-cover"
                  />
                )}
                <CardHeader>
                  <CardTitle>{club.name}</CardTitle>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{club.description}</p>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-slate-500">
                    Coordinator: {club.coordinator?.name || 'Not assigned'} · {club.memberCount} members · {club.eventCount} events
                  </p>
                  <div className="mt-4 flex gap-2">
                    {user?.role === 'student' && (
                      <Button
                        type="button"
                        size="sm"
                        variant={club.isMember ? 'secondary' : 'primary'}
                        onClick={() => toggleMembership(club)}
                      >
                        {club.isMember ? 'Leave club' : 'Join club'}
                      </Button>
                    )}
                    {managedIds.has(club.id) && (
                      <Button type="button" size="sm" variant="secondary" onClick={() => startEditing(club)}>
                        Manage
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card><CardContent><p className="text-sm text-slate-500">No clubs have been published yet.</p></CardContent></Card>
        )}
      </section>
    </div>
  )
}
