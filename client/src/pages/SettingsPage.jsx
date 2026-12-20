import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { authApi, getApiErrorMessage } from '../services/api.js'

const DAYS = [
  { id: 'monday', label: 'Monday' },
  { id: 'tuesday', label: 'Tuesday' },
  { id: 'wednesday', label: 'Wednesday' },
  { id: 'thursday', label: 'Thursday' },
  { id: 'friday', label: 'Friday' },
  { id: 'saturday', label: 'Saturday' },
  { id: 'sunday', label: 'Sunday' },
]
const DEFAULT_ACTIVE_DAYS = {
  monday: true,
  tuesday: true,
  wednesday: true,
  thursday: true,
  friday: true,
  saturday: false,
  sunday: false,
}

function profileFromUser(user) {
  return {
    name: user?.name || '',
    email: user?.email || '',
  }
}

export function SettingsPage() {
  const { user, updateUser, clearSession } = useAuth()
  const navigate = useNavigate()
  const [profile, setProfile] = useState(() => profileFromUser(user))
  const [settings, setSettings] = useState({
    emailEnabled: true,
    reminderTime: 10,
    activeDays: { ...DEFAULT_ACTIVE_DAYS },
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [profileError, setProfileError] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [settingsError, setSettingsError] = useState('')
  const [settingsMessage, setSettingsMessage] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingSettings, setSavingSettings] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    let active = true
    authApi.settings()
      .then(({ data }) => {
        if (!active) return
        setSettings({
          emailEnabled: data.emailEnabled ?? true,
          reminderTime: data.reminderTime ?? 10,
          activeDays: {
            ...DEFAULT_ACTIVE_DAYS,
            ...(data.activeDays || {}),
          },
        })
      })
      .catch((error) => {
        if (active) {
          setLoadError(getApiErrorMessage(error, 'Unable to load your settings.'))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  function updateProfileField(field, value) {
    setProfile((current) => ({ ...current, [field]: value }))
    setProfileError('')
    setProfileMessage('')
  }

  function updateActiveDay(day, enabled) {
    setSettings((current) => ({
      ...current,
      activeDays: { ...current.activeDays, [day]: enabled },
    }))
    setSettingsError('')
    setSettingsMessage('')
  }

  async function saveProfile(event) {
    event.preventDefault()
    setProfileError('')
    setProfileMessage('')
    if (!profile.name.trim() || !profile.email.trim()) {
      setProfileError('Name and email are required.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim())) {
      setProfileError('Enter a valid email address.')
      return
    }

    setSavingProfile(true)
    try {
      const { data } = await authApi.updateProfile({
        ...profile,
        name: profile.name.trim(),
        email: profile.email.trim(),
      })
      updateUser(data.user)
      setProfile(profileFromUser(data.user))
      setProfileMessage('Your profile has been updated.')
    } catch (error) {
      setProfileError(getApiErrorMessage(error, 'Unable to update your profile.'))
    } finally {
      setSavingProfile(false)
    }
  }

  async function saveSettings(event) {
    event.preventDefault()
    setSettingsError('')
    setSettingsMessage('')
    setSavingSettings(true)

    try {
      const { data } = await authApi.saveSettings({
        emailEnabled: settings.emailEnabled,
        reminderTime: Number(settings.reminderTime),
        activeDays: settings.activeDays,
      })
      setSettings({
        emailEnabled: data.settings.emailEnabled,
        reminderTime: data.settings.reminderTime,
        activeDays: { ...DEFAULT_ACTIVE_DAYS, ...data.settings.activeDays },
      })
      setSettingsMessage('Your notification preferences have been saved.')
    } catch (error) {
      setSettingsError(getApiErrorMessage(error, 'Unable to save your settings.'))
    } finally {
      setSavingSettings(false)
    }
  }

  async function deleteAccount(event) {
    event.preventDefault()
    if (deleteConfirmation !== 'DELETE') {
      setDeleteError('Type DELETE exactly to confirm account deletion.')
      return
    }

    setDeleteError('')
    setDeleting(true)
    try {
      await authApi.deleteAccount()
      clearSession()
      navigate('/login', {
        replace: true,
        state: { message: 'Your account and its timetable data were deleted.' },
      })
    } catch (error) {
      setDeleteError(getApiErrorMessage(error, 'Unable to delete your account.'))
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-72 items-center justify-center gap-3 text-sm font-medium text-slate-600" role="status">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
        Loading your settings…
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-brand-700">PREFERENCES</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
          Settings
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Manage your profile, reminders, and account.
        </p>
      </header>

      {loadError && <MessageBox variant="error">{loadError}</MessageBox>}

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
            PERSONAL DETAILS
          </p>
          <CardTitle className="mt-2 text-lg">Your profile</CardTitle>
          <p className="mt-1 text-sm text-slate-500">
            Keep your account information up to date.
          </p>
        </CardHeader>
        <CardContent>
          {profileError && (
            <MessageBox variant="error" className="mb-4">{profileError}</MessageBox>
          )}
          {profileMessage && (
            <MessageBox variant="success" className="mb-4">{profileMessage}</MessageBox>
          )}
          <form onSubmit={saveProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Full name"
                autoComplete="name"
                value={profile.name}
                onChange={(event) => updateProfileField('name', event.target.value)}
                maxLength={100}
                required
              />
              <Input
                label="Email address"
                type="email"
                autoComplete="email"
                value={profile.email}
                onChange={(event) => updateProfileField('email', event.target.value)}
                maxLength={254}
                required
              />
              <Input label="Roll number" value={user?.rollNumber || ''} readOnly />
              <Input label="Department" value={user?.department || ''} readOnly />
              <Input label="Year" value={user?.year || ''} readOnly />
              <Input label="Semester" value={user?.semester || ''} readOnly />
              <Input label="Section" value={user?.section || ''} readOnly />
              <p className="text-xs text-slate-500 sm:col-span-2">
                Enrollment details can only be changed by an administrator.
              </p>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? 'Saving profile…' : 'Save profile'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
            EMAIL REMINDERS
          </p>
          <CardTitle className="mt-2 text-lg">Notification preferences</CardTitle>
          <p className="mt-1 text-sm text-slate-500">
            Choose when classPulse emails you about your classes.
          </p>
        </CardHeader>
        <CardContent>
          {settingsError && (
            <MessageBox variant="error" className="mb-4">{settingsError}</MessageBox>
          )}
          {settingsMessage && (
            <MessageBox variant="success" className="mb-4">{settingsMessage}</MessageBox>
          )}
          <form onSubmit={saveSettings} className="space-y-6">
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 p-4">
              <span>
                <span className="block text-sm font-semibold text-slate-800">
                  Enable email alerts
                </span>
                <span className="mt-1 block text-sm text-slate-500">
                  Receive class reminders and room-change notifications.
                </span>
              </span>
              <input
                type="checkbox"
                checked={settings.emailEnabled}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    emailEnabled: event.target.checked,
                  }))
                }
                className="mt-1 h-5 w-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                aria-label="Enable email alerts"
              />
            </label>

            <SelectField
              id="reminder-time"
              label="Remind me before class"
              value={String(settings.reminderTime)}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  reminderTime: Number(event.target.value),
                }))
              }
            >
              {[5, 10, 15, 30].map((minutes) => (
                <option key={minutes} value={minutes}>{minutes} minutes before</option>
              ))}
            </SelectField>

            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">Active days</legend>
              <p className="mt-1 text-sm text-slate-500">
                Select the days on which you want to receive email reminders.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DAYS.map((day) => (
                  <label
                    key={day.id}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(settings.activeDays[day.id])}
                      onChange={(event) => updateActiveDay(day.id, event.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    {day.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex justify-end">
              <Button type="submit" disabled={savingSettings}>
                {savingSettings ? 'Saving preferences…' : 'Save notification settings'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-rose-200">
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-rose-700">
            DANGER ZONE
          </p>
          <CardTitle className="mt-2 text-lg">Delete account</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="max-w-2xl text-sm leading-6 text-slate-600">
            Permanently remove your profile, timetable, and notification settings.
            This cannot be undone.
          </p>
          <Button
            variant="danger"
            className="mt-4"
            onClick={() => {
              setDeleteConfirmation('')
              setDeleteError('')
              setDeleteOpen(true)
            }}
          >
            Delete my account
          </Button>
        </CardContent>
      </Card>

      {deleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleting) setDeleteOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <p className="text-xs font-semibold uppercase tracking-widest text-rose-700">
              PERMANENT ACTION
            </p>
            <h2 id="delete-title" className="mt-2 text-xl font-semibold text-slate-950">
              Confirm account deletion
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Your profile, all class schedules, and notification preferences will be deleted.
              Type <strong>DELETE</strong> to continue.
            </p>
            {deleteError && (
              <MessageBox variant="error" className="mt-4">{deleteError}</MessageBox>
            )}
            <form onSubmit={deleteAccount} className="mt-5 space-y-4">
              <Input
                label="Confirmation"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                placeholder="Type DELETE"
                autoComplete="off"
                required
              />
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setDeleteOpen(false)}
                  disabled={deleting}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="danger" disabled={deleting}>
                  {deleting ? 'Deleting account…' : 'Permanently delete'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
