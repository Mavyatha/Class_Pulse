import { useEffect, useMemo, useState } from 'react'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { authApi, getApiErrorMessage } from '../services/api.js'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function emptySchedule() {
  return Object.fromEntries(DAYS.map((day) => [day, []]))
}

function asSlot(slot = {}) {
  return {
    startTime: slot.startTime || '09:00',
    endTime: slot.endTime || '09:50',
    subject: slot.subject || '',
    faculty: slot.faculty || '',
    building: slot.building || '',
    roomNo: slot.roomNo || '',
  }
}

function timeToMinutes(value) {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function isValidTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '')
}

function todayName() {
  return ['Sunday', ...DAYS.slice(0, 6)][new Date().getDay()]
}

export function TimetablePage() {
  const [schedule, setSchedule] = useState(emptySchedule)
  const [quickClass, setQuickClass] = useState({
    day: todayName(),
    startTime: '09:00',
    endTime: '09:50',
    subject: '',
    faculty: '',
    building: '',
    roomNo: '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    authApi.timetable()
      .then(({ data }) => {
        if (!active) return
        const loaded = emptySchedule()
        data.forEach((entry) => {
          if (DAYS.includes(entry.day)) {
            loaded[entry.day] = (entry.slots || [])
              .map(asSlot)
              .sort((a, b) => a.startTime.localeCompare(b.startTime))
          }
        })
        setSchedule(loaded)
      })
      .catch((requestError) => {
        if (active) {
          setError(getApiErrorMessage(requestError, 'Unable to load your timetable.'))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const totalClasses = useMemo(
    () => Object.values(schedule).reduce((total, slots) => total + slots.length, 0),
    [schedule],
  )

  function updateQuickClass(field, value) {
    setQuickClass((current) => ({ ...current, [field]: value }))
  }

  function updateSlot(day, index, field, value) {
    setSchedule((current) => ({
      ...current,
      [day]: current[day].map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, [field]: value } : slot,
      ),
    }))
    setMessage('')
  }

  function addSlot(day) {
    setSchedule((current) => ({
      ...current,
      [day]: [...current[day], asSlot()],
    }))
    setMessage('')
  }

  function removeSlot(day, index) {
    setSchedule((current) => ({
      ...current,
      [day]: current[day].filter((_, slotIndex) => slotIndex !== index),
    }))
    setMessage('Class removed from the draft. Save changes to confirm.')
  }

  function addQuickClass(event) {
    event.preventDefault()
    setError('')
    const subject = quickClass.subject.trim()
    if (!subject) {
      setError('Enter a subject before adding the class.')
      return
    }
    if (
      !isValidTime(quickClass.startTime) ||
      !isValidTime(quickClass.endTime) ||
      timeToMinutes(quickClass.endTime) <= timeToMinutes(quickClass.startTime)
    ) {
      setError('Class end time must be after its start time.')
      return
    }

    const slot = asSlot({ ...quickClass, subject })
    setSchedule((current) => ({
      ...current,
      [quickClass.day]: [...current[quickClass.day], slot].sort((a, b) =>
        a.startTime.localeCompare(b.startTime),
      ),
    }))
    setQuickClass((current) => ({
      ...current,
      subject: '',
      faculty: '',
      building: '',
      roomNo: '',
    }))
    setMessage(`${subject} added to ${quickClass.day}. Save changes to keep it.`)
  }

  async function saveAll() {
    setError('')
    setMessage('')
    const incompleteDay = DAYS.find((day) =>
      schedule[day].some(
        (slot) =>
          !slot.subject.trim() ||
          !isValidTime(slot.startTime) ||
          !isValidTime(slot.endTime) ||
          timeToMinutes(slot.endTime) <= timeToMinutes(slot.startTime),
      ),
    )
    if (incompleteDay) {
      setError(`Complete each class and check its time range for ${incompleteDay}, or remove the unfinished row.`)
      return
    }

    setSaving(true)
    const results = await Promise.all(
      DAYS.map(async (day) => {
        try {
          await authApi.saveTimetableDay(day, schedule[day])
          return { day, ok: true }
        } catch (requestError) {
          return { day, ok: false, error: requestError }
        }
      }),
    )
    setSaving(false)

    const failures = results.filter((result) => !result.ok)
    if (failures.length) {
      const names = failures.map((result) => result.day).join(', ')
      const firstError = failures[0].error
      setError(
        `${getApiErrorMessage(firstError, 'Unable to save every day.')} Some changes may have saved. Please retry for: ${names}.`,
      )
      return
    }
    setMessage('Your full weekly timetable is saved.')
  }

  if (loading) {
    return (
      <div className="flex min-h-72 items-center justify-center gap-3 text-sm font-medium text-slate-600" role="status">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
        Loading your timetable…
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold text-brand-700">WEEKLY PLANNER</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Your timetable
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Add and organize classes for each day. Changes are saved to your account.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-500">{totalClasses} classes this week</span>
          <Button onClick={saveAll} disabled={saving}>
            {saving ? 'Saving…' : 'Save all changes'}
          </Button>
        </div>
      </header>

      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="success">{message}</MessageBox>}

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
            QUICK ADD
          </p>
          <CardTitle className="mt-2 text-lg">Add a class to your week</CardTitle>
          <p className="mt-1 text-sm text-slate-500">
            Add the essentials now; you can adjust details in the day cards below.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={addQuickClass} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              id="quick-day"
              label="Day"
              value={quickClass.day}
              onChange={(event) => updateQuickClass('day', event.target.value)}
            >
              {DAYS.map((day) => <option key={day} value={day}>{day}</option>)}
            </SelectField>
            <Input
              label="Subject"
              value={quickClass.subject}
              onChange={(event) => updateQuickClass('subject', event.target.value)}
              placeholder="e.g. Database Systems"
              maxLength={120}
              required
            />
            <Input
              label="Start time"
              type="time"
              value={quickClass.startTime}
              onChange={(event) => updateQuickClass('startTime', event.target.value)}
              required
            />
            <Input
              label="End time"
              type="time"
              value={quickClass.endTime}
              onChange={(event) => updateQuickClass('endTime', event.target.value)}
              required
            />
            <Input
              label="Faculty (optional)"
              value={quickClass.faculty}
              onChange={(event) => updateQuickClass('faculty', event.target.value)}
              maxLength={100}
            />
            <Input
              label="Building (optional)"
              value={quickClass.building}
              onChange={(event) => updateQuickClass('building', event.target.value)}
              maxLength={100}
            />
            <Input
              label="Room (optional)"
              value={quickClass.roomNo}
              onChange={(event) => updateQuickClass('roomNo', event.target.value)}
              maxLength={100}
            />
            <div className="flex items-end">
              <Button type="submit" variant="secondary" className="w-full">
                Add class
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="grid gap-4 lg:grid-cols-2" aria-label="Classes by day">
        {DAYS.map((day) => (
          <Card key={day}>
            <CardHeader className="flex items-center justify-between gap-3">
              <div>
                <CardTitle>{day}</CardTitle>
                <p className="mt-1 text-xs text-slate-500">
                  {schedule[day].length} {schedule[day].length === 1 ? 'class' : 'classes'}
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => addSlot(day)}
                aria-label={`Add class to ${day}`}
              >
                + Add
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {schedule[day].length === 0 && (
                <p className="rounded-xl bg-slate-50 px-3 py-5 text-center text-sm text-slate-500">
                  No classes scheduled.
                </p>
              )}
              {schedule[day].map((slot, index) => (
                <div
                  key={`${day}-${index}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Class {index + 1}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeSlot(day, index)}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      aria-label={`Remove class ${index + 1} from ${day}`}
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      label="Subject"
                      value={slot.subject}
                      onChange={(event) => updateSlot(day, index, 'subject', event.target.value)}
                      maxLength={120}
                      required
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        label="Start"
                        type="time"
                        value={slot.startTime}
                        onChange={(event) => updateSlot(day, index, 'startTime', event.target.value)}
                        required
                      />
                      <Input
                        label="End"
                        type="time"
                        value={slot.endTime}
                        onChange={(event) => updateSlot(day, index, 'endTime', event.target.value)}
                        required
                      />
                    </div>
                    <Input
                      label="Faculty"
                      value={slot.faculty}
                      onChange={(event) => updateSlot(day, index, 'faculty', event.target.value)}
                      maxLength={100}
                    />
                    <Input
                      label="Building"
                      value={slot.building}
                      onChange={(event) => updateSlot(day, index, 'building', event.target.value)}
                      maxLength={100}
                    />
                    <Input
                      label="Room"
                      value={slot.roomNo}
                      onChange={(event) => updateSlot(day, index, 'roomNo', event.target.value)}
                      maxLength={100}
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="flex justify-end border-t border-slate-200 pt-5">
        <Button onClick={saveAll} disabled={saving}>
          {saving ? 'Saving timetable…' : 'Save all changes'}
        </Button>
      </div>
    </div>
  )
}
