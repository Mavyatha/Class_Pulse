import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { getApiErrorMessage, portalApi } from '../services/api.js'

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function FeeAnalytics({ fees }) {
  const balances = fees.reduce((totals, fee) => {
    const currency = fee.currency || '—'
    const current = totals.get(currency) || { total: 0, paid: 0, pending: 0 }
    current.total += Number(fee.totalAmount) || 0
    current.paid += Number(fee.paidAmount) || 0
    current.pending += Number(fee.pendingAmount) || 0
    totals.set(currency, current)
    return totals
  }, new Map())

  return (
    <Card>
      <CardHeader>
        <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">COLLECTION OVERVIEW</p>
        <CardTitle className="mt-2 text-lg">Fee analytics</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {[...balances.entries()].map(([currency, totals]) => {
          const paidPercent = totals.total ? Math.min(100, (totals.paid / totals.total) * 100) : 0
          const pendingPercent = totals.total ? Math.min(100 - paidPercent, (totals.pending / totals.total) * 100) : 0
          return (
            <div key={currency}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <p className="font-semibold text-slate-800">{currency} fee portfolio</p>
                <p className="text-slate-600">{currency} {totals.paid.toFixed(2)} collected of {totals.total.toFixed(2)}</p>
              </div>
              <div
                role="img"
                aria-label={`${currency}: ${totals.paid.toFixed(2)} paid and ${totals.pending.toFixed(2)} pending out of ${totals.total.toFixed(2)}`}
                className="flex h-3 overflow-hidden rounded-full bg-slate-100"
              >
                <span className="h-full bg-brand-600 transition-all duration-500" style={{ width: `${paidPercent}%` }} />
                <span className="h-full bg-brand-200 transition-all duration-500" style={{ width: `${pendingPercent}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                <span>Paid: {currency} {totals.paid.toFixed(2)}</span>
                <span>Pending: {currency} {totals.pending.toFixed(2)}</span>
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

function StudentFees({ fees, payments, loading, error, reload }) {
  const [feeId, setFeeId] = useState('')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  async function submitPayment(event) {
    event.preventDefault()
    setMessage('')
    setSaving(true)
    let payment
    try {
      const { data } = await portalApi.submitPayment(feeId, {
        amount: Number(amount),
        reference,
      })
      payment = data
      if (receipt) await portalApi.uploadReceipt(payment._id, receipt)
      setAmount('')
      setReference('')
      setReceipt(null)
      setMessage('Payment record submitted for administrator verification.')
      await reload()
    } catch (requestError) {
      if (payment) {
        setMessage('Payment was recorded, but the receipt upload failed. Retry the receipt from the payment history.')
        await reload()
      } else {
        setMessage(getApiErrorMessage(requestError, 'Unable to submit the payment record.'))
      }
    } finally {
      setSaving(false)
    }
  }

  async function uploadReceipt(paymentId, file) {
    try {
      await portalApi.uploadReceipt(paymentId, file)
      setMessage('Receipt uploaded.')
      await reload()
    } catch (requestError) {
      setMessage(getApiErrorMessage(requestError, 'Unable to upload the receipt.'))
    }
  }

  function chooseFee(nextFeeId) {
    if (feeId === nextFeeId) return
    setFeeId(nextFeeId)
    setAmount('')
    setReference('')
    setReceipt(null)
  }

  async function downloadReceipt(paymentId) {
    try {
      const { data } = await portalApi.downloadReceipt(paymentId)
      downloadBlob(data, `classPulse-fee-receipt-${paymentId}`)
    } catch (requestError) {
      setMessage(getApiErrorMessage(requestError, 'Unable to download the receipt.'))
    }
  }

  if (loading) return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading fee records…</p>

  return (
    <div className="space-y-6">
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="info">{message}</MessageBox>}
      {!fees.length && <MessageBox variant="info">No fee records have been assigned to your account.</MessageBox>}
      {fees.map((fee) => (
        <Card key={fee._id}>
          <CardHeader className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">SEMESTER {fee.semester}</p>
              <CardTitle className="mt-2 text-lg">Fee statement</CardTitle>
              <p className="mt-1 text-sm text-slate-500">Due {new Date(fee.dueAt).toLocaleDateString()}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${fee.status === 'Paid' ? 'bg-emerald-50 text-emerald-700' : fee.status === 'Partially Paid' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
              {fee.status}
            </span>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2">Fee item</th><th className="text-right">Amount ({fee.currency})</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {fee.items.map((item, index) => <tr key={`${item.description}-${index}`}><td className="py-2">{item.description}</td><td className="text-right">{Number(item.amount).toFixed(2)}</td></tr>)}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
              <p>Total: <strong>{fee.currency} {Number(fee.totalAmount).toFixed(2)}</strong></p>
              <p>Paid: <strong>{fee.currency} {Number(fee.paidAmount).toFixed(2)}</strong></p>
              <p>Balance: <strong>{fee.currency} {Number(fee.pendingAmount).toFixed(2)}</strong></p>
            </div>
            {fee.note && <p className="text-sm text-slate-600">{fee.note}</p>}
            {fee.pendingAmount > 0 && (
              <form onSubmit={submitPayment} className="space-y-3 rounded-xl border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-900">Record a manual payment</h3>
                <p className="text-xs text-slate-500">No payment is processed here. Submit the amount and transaction reference for staff verification.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label={`Amount (${fee.currency})`} type="number" min="0.01" max={fee.pendingAmount} step="0.01" value={feeId === fee._id ? amount : ''} onFocus={() => chooseFee(fee._id)} onChange={(event) => { chooseFee(fee._id); setAmount(event.target.value) }} required />
                  <Input label="Transaction reference (optional)" value={feeId === fee._id ? reference : ''} onFocus={() => chooseFee(fee._id)} onChange={(event) => { chooseFee(fee._id); setReference(event.target.value) }} maxLength={100} />
                  <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                    Upload receipt (PDF, PNG or JPEG)
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      onChange={(event) => { chooseFee(fee._id); setReceipt(event.target.files?.[0] || null) }}
                      className="mt-2 block w-full rounded-lg border border-slate-300 p-2 text-sm"
                    />
                  </label>
                </div>
                <Button type="submit" disabled={saving || feeId !== fee._id}>{saving ? 'Submitting…' : 'Submit payment record'}</Button>
              </form>
            )}
          </CardContent>
        </Card>
      ))}
      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">HISTORY</p>
          <CardTitle className="mt-2 text-lg">Payment transactions</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2">Date</th><th>Semester</th><th>Amount</th><th>Status</th><th>Receipt</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((payment) => (
                    <tr key={payment._id}>
                      <td className="py-3">{new Date(payment.createdAt).toLocaleDateString()}</td>
                      <td>{payment.feeId?.semester}</td>
                      <td>{payment.currency} {Number(payment.amount).toFixed(2)}</td>
                      <td className="capitalize">{payment.status}</td>
                      <td>
                        {payment.receiptFileId ? (
                          <Button type="button" variant="subtle" size="sm" onClick={() => downloadReceipt(payment._id)}>Download</Button>
                        ) : payment.status === 'pending' ? (
                          <label className="cursor-pointer text-xs font-semibold text-brand-700">
                            Upload
                            <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="sr-only" onChange={(event) => {
                              const file = event.target.files?.[0]
                              if (file) uploadReceipt(payment._id, file)
                            }} />
                          </label>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-500">No payment transactions recorded yet.</p>}
        </CardContent>
      </Card>
    </div>
  )
}

function AdminFees({ users, fees, payments, reload, error }) {
  const students = users.filter((user) => user.role === 'student')
  const [studentId, setStudentId] = useState('')
  const [semester, setSemester] = useState('')
  const [currency, setCurrency] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [note, setNote] = useState('')
  const [items, setItems] = useState([{ description: '', amount: '' }])
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const [paymentNotes, setPaymentNotes] = useState({})

  async function createFee(event) {
    event.preventDefault()
    setActionError('')
    setMessage('')
    setSaving(true)
    try {
      await portalApi.createFee({
        studentId,
        semester,
        currency: currency.trim().toUpperCase(),
        dueAt,
        note,
        items: items.map((item) => ({ description: item.description, amount: Number(item.amount) })),
      })
      setMessage('Fee record created.')
      setItems([{ description: '', amount: '' }])
      setNote('')
      await reload()
    } catch (requestError) {
      setActionError(getApiErrorMessage(requestError, 'Unable to create the fee record.'))
    } finally {
      setSaving(false)
    }
  }

  async function updatePayment(paymentId, status) {
    setActionError('')
    setMessage('')
    try {
      await portalApi.updatePayment(paymentId, { status, note: paymentNotes[paymentId] || '' })
      setMessage(`Payment ${status}.`)
      await reload()
    } catch (requestError) {
      setActionError(getApiErrorMessage(requestError, 'Unable to update payment status.'))
    }
  }

  async function downloadReceipt(paymentId) {
    try {
      const { data } = await portalApi.downloadReceipt(paymentId)
      downloadBlob(data, `classPulse-fee-receipt-${paymentId}`)
    } catch (requestError) {
      setActionError(getApiErrorMessage(requestError, 'Unable to download the receipt.'))
    }
  }

  async function updateFee(fee, field, value) {
    try {
      await portalApi.updateFee(fee._id, { [field]: value })
      setMessage('Fee record updated.')
      await reload()
    } catch (requestError) {
      setActionError(getApiErrorMessage(requestError, 'Unable to update the fee record.'))
    }
  }

  return (
    <div className="space-y-6">
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {actionError && <MessageBox variant="error">{actionError}</MessageBox>}
      {message && <MessageBox variant="success">{message}</MessageBox>}
      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">ADMIN · FEES</p>
          <CardTitle className="mt-2 text-lg">Create a semester fee record</CardTitle>
        </CardHeader>
        <CardContent>
          {!students.length ? <MessageBox variant="info">There are no student accounts to assign fees to.</MessageBox> : (
            <form onSubmit={createFee} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <SelectField id="fee-student" label="Student" value={studentId} onChange={(event) => setStudentId(event.target.value)} required>
                  <option value="">Select a student</option>
                  {students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.rollNumber}</option>)}
                </SelectField>
                <Input label="Semester" value={semester} onChange={(event) => setSemester(event.target.value)} required maxLength={20} />
                <Input label="Currency (ISO 4217)" value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} placeholder="e.g. INR" required maxLength={3} />
                <Input label="Payment due date" type="date" value={dueAt} onChange={(event) => setDueAt(event.target.value)} required />
              </div>
              <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-800">Fee breakdown</p>
                {items.map((item, index) => (
                  <div key={`fee-item-${index}`} className="grid gap-3 sm:grid-cols-[1fr_12rem_auto]">
                    <Input label={`Item ${index + 1}`} value={item.description} onChange={(event) => setItems((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, description: event.target.value } : entry))} required maxLength={120} />
                    <Input label="Amount" type="number" min="0" step="0.01" value={item.amount} onChange={(event) => setItems((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, amount: event.target.value } : entry))} required />
                    <Button type="button" variant="subtle" className="self-end" disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, entryIndex) => entryIndex !== index))}>Remove</Button>
                  </div>
                ))}
                <Button type="button" variant="secondary" onClick={() => setItems((current) => [...current, { description: '', amount: '' }])}>Add fee item</Button>
              </div>
              <Input label="Note (optional)" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} />
              <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create fee record'}</Button></div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">OVERVIEW</p>
          <CardTitle className="mt-2 text-lg">Student balances</CardTitle>
        </CardHeader>
        <CardContent>
          {fees.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2">Student</th><th>Semester</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>Due</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {fees.map((fee) => (
                    <tr key={fee._id}>
                      <td className="py-3">{fee.studentId?.name}<span className="block text-xs text-slate-500">{fee.studentId?.rollNumber}</span></td>
                      <td>{fee.semester}</td>
                      <td>{fee.currency} {Number(fee.totalAmount).toFixed(2)}</td>
                      <td>{fee.currency} {Number(fee.paidAmount).toFixed(2)}</td>
                      <td>{fee.currency} {Number(fee.pendingAmount).toFixed(2)}</td>
                      <td>{fee.status}</td>
                      <td>
                        <input
                          aria-label={`Due date for ${fee.studentId?.name}, semester ${fee.semester}`}
                          type="date"
                          className="rounded border border-slate-300 px-2 py-1"
                          value={new Date(fee.dueAt).toISOString().slice(0, 10)}
                          onChange={(event) => updateFee(fee, 'dueAt', event.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-500">No fee records have been created.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">RECONCILIATION</p>
          <CardTitle className="mt-2 text-lg">Manual payment verification</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length ? (
            <div className="space-y-3">
              {payments.map((payment) => (
                <div key={payment._id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{payment.studentId?.name} · {payment.feeId?.semester}</p>
                    <p className="mt-1 text-xs text-slate-500">{payment.currency} {Number(payment.amount).toFixed(2)} · {payment.reference || 'No reference'} · {payment.status}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {payment.receiptFileId && <Button type="button" variant="secondary" size="sm" onClick={() => downloadReceipt(payment._id)}>Receipt</Button>}
                    {payment.status === 'pending' && (
                      <>
                        <Input label="Verification note" value={paymentNotes[payment._id] || ''} onChange={(event) => setPaymentNotes((current) => ({ ...current, [payment._id]: event.target.value }))} maxLength={500} />
                        <Button type="button" size="sm" onClick={() => updatePayment(payment._id, 'verified')}>Verify</Button>
                        <Button type="button" variant="danger" size="sm" onClick={() => updatePayment(payment._id, 'rejected')}>Reject</Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-500">No payments are waiting for review.</p>}
        </CardContent>
      </Card>
    </div>
  )
}

export function FeesPage() {
  const { user } = useAuth()
  const role = user?.role || 'student'
  const isAdmin = role === 'admin'
  const [fees, setFees] = useState([])
  const [payments, setPayments] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadData = useCallback(async () => {
    try {
      const requests = isAdmin
        ? await Promise.all([portalApi.fees(), portalApi.payments(), portalApi.users('student')])
        : await Promise.all([portalApi.fees(), portalApi.payments()])
      setError('')
      setFees(requests[0].data)
      setPayments(requests[1].data)
      if (isAdmin) setUsers(requests[2].data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to load fee records.'))
    } finally {
      setLoading(false)
    }
  }, [isAdmin])

  useEffect(() => {
    let active = true
    const requests = isAdmin
      ? Promise.all([portalApi.fees(), portalApi.payments(), portalApi.users('student')])
      : Promise.all([portalApi.fees(), portalApi.payments()])
    requests
      .then((results) => {
        if (!active) return
        setError('')
        setFees(results[0].data)
        setPayments(results[1].data)
        if (isAdmin) setUsers(results[2].data)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load fee records.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [isAdmin])

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-brand-700">FINANCIALS</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Fees</h1>
        <p className="mt-2 text-sm text-slate-600">
          {isAdmin ? 'Manage fee schedules and verify manually recorded payments.' : 'Review your fee balance and payment history.'}
        </p>
      </header>
      {loading ? <p className="py-16 text-center text-sm text-slate-500" role="status">Loading fees…</p> : isAdmin
        ? <>
            {fees.length > 0 && <FeeAnalytics fees={fees} />}
            <AdminFees users={users} fees={fees} payments={payments} reload={loadData} error={error} />
          </>
        : <>
            {fees.length > 0 && <FeeAnalytics fees={fees} />}
            <StudentFees fees={fees} payments={payments} loading={loading} error={error} reload={loadData} />
          </>}
    </div>
  )
}
