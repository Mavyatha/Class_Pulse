import { useEffect, useState } from 'react'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { getApiErrorMessage, portalApi } from '../services/api.js'

export function NotificationsPage() {
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    portalApi.notifications()
      .then(({ data }) => {
        if (!active) return
        setNotifications(data.notifications)
        setUnreadCount(data.unreadCount)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load notifications.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function markRead(notificationId) {
    if (notifications.find((notification) => notification._id === notificationId)?.readAt) return
    setError('')
    try {
      const { data } = await portalApi.markNotificationRead(notificationId)
      setNotifications((current) => current.map((notification) =>
        notification._id === notificationId ? data : notification,
      ))
      setUnreadCount((count) => Math.max(0, count - 1))
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update this notification.'))
    }
  }

  async function markAllRead() {
    setSaving(true)
    setError('')
    try {
      await portalApi.markAllNotificationsRead()
      const readAt = new Date().toISOString()
      setNotifications((current) => current.map((notification) =>
        notification.readAt ? notification : { ...notification, readAt },
      ))
      setUnreadCount(0)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update notifications.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading notifications…</p>

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-brand-700">YOUR UPDATES</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Notifications</h1>
          <p className="mt-2 text-sm text-slate-600">{unreadCount} unread notification{unreadCount === 1 ? '' : 's'}.</p>
        </div>
        <Button type="button" variant="secondary" onClick={markAllRead} disabled={!unreadCount || saving}>
          {saving ? 'Updating…' : 'Mark all as read'}
        </Button>
      </header>
      {error && <MessageBox variant="error">{error}</MessageBox>}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent notifications</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {notifications.length ? (
            <ol className="divide-y divide-slate-100">
              {notifications.map((notification) => (
                <li key={notification._id} className={`flex items-start gap-4 py-4 ${notification.readAt ? '' : 'bg-brand-50/50'}`}>
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${notification.readAt ? 'bg-slate-300' : 'bg-brand-600'}`} aria-label={notification.readAt ? 'Read' : 'Unread'} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-slate-900">{notification.title}</h2>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">{notification.category}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{notification.body}</p>
                    <time className="mt-2 block text-xs text-slate-500" dateTime={notification.createdAt}>
                      {new Date(notification.createdAt).toLocaleString()}
                    </time>
                  </div>
                  {!notification.readAt && (
                    <Button type="button" size="sm" variant="secondary" onClick={() => markRead(notification._id)}>Mark read</Button>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <div className="py-12 text-center">
              <p className="font-semibold text-slate-800">You’re all caught up</p>
              <p className="mt-1 text-sm text-slate-500">New notices and account updates will show here.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
