import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { Button } from '../components/Button.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { getApiErrorMessage, portalApi } from '../services/api.js'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function blankSchedule() {
  return Object.fromEntries(DAYS.map((day) => [day, []]))
}

function AdminManagement() {
  const [users, setUsers] = useState([])
  const [departments, setDepartments] = useState([])
  const [sections, setSections] = useState([])
  const [subjects, setSubjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [departmentName, setDepartmentName] = useState('')
  const [departmentCode, setDepartmentCode] = useState('')
  const [newSection, setNewSection] = useState({ departmentId: '', name: '', year: '', semester: '' })
  const [newSubject, setNewSubject] = useState({
    code: '', name: '', department: '', year: '', semester: '', section: '', credits: '0',
  })
  const [editingSubjectId, setEditingSubjectId] = useState('')
  const [facultyIds, setFacultyIds] = useState([])
  const [selectedCohortUserId, setSelectedCohortUserId] = useState('')
  const [cohortForm, setCohortForm] = useState({
    departmentId: '',
    year: '',
    semester: '',
    section: '',
  })
  const [savingCohort, setSavingCohort] = useState(false)
  const [selectedUserId, setSelectedUserId] = useState('')
  const [timetableDay, setTimetableDay] = useState('Monday')
  const [timetable, setTimetable] = useState(blankSchedule)
  const [saving, setSaving] = useState(false)

  const faculty = useMemo(() => users.filter((user) => user.role === 'faculty'), [users])
  const students = useMemo(() => users.filter((user) => user.role === 'student'), [users])
  const timetableUser = users.find((user) => user.id === selectedUserId)
  const availableCohortSections = sections.filter((section) => {
    const sectionDepartmentId = section.departmentId?._id || section.departmentId
    return section.active &&
      String(sectionDepartmentId) === cohortForm.departmentId &&
      section.year === cohortForm.year &&
      section.semester === cohortForm.semester
  })

  function populateFaculty(subject) {
    return {
      ...subject,
      facultyIds: (subject.facultyIds || [])
        .map((item) => {
          if (item && typeof item === 'object' && item.name) return item
          const id = item && typeof item === 'object' ? item._id || item.id || item : item
          return users.find((user) => user.id === String(id))
        })
        .filter(Boolean),
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([
      portalApi.users(),
      portalApi.departments(),
      portalApi.sections({}),
      portalApi.subjects(),
    ])
      .then(([userResponse, departmentResponse, sectionResponse, subjectResponse]) => {
        if (!active) return
        setUsers(userResponse.data)
        setDepartments(departmentResponse.data)
        setSections(sectionResponse.data)
        setSubjects(subjectResponse.data)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Unable to load administration data.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function changeRole(userId, role) {
    setError('')
    setMessage('')
    try {
      const { data } = await portalApi.updateUserRole(userId, role)
      setUsers((current) => current.map((user) => user.id === userId ? { ...user, role: data.user.role } : user))
      setMessage(`Updated ${data.user.name} to ${role}.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update this role.'))
    }
  }

  function chooseCohortStudent(userId) {
    const student = students.find((item) => item.id === userId)
    const department = departments.find((item) => item.name === student?.department)
    setSelectedCohortUserId(userId)
    setCohortForm({
      departmentId: department?._id || '',
      year: student?.year || '',
      semester: student?.semester || '',
      section: student?.section || '',
    })
  }

  async function saveStudentCohort(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSavingCohort(true)
    try {
      const { data } = await portalApi.updateUserCohort(selectedCohortUserId, cohortForm)
      setUsers((current) => current.map((user) =>
        user.id === data.user.id
          ? {
            ...user,
            department: data.user.department,
            year: data.user.year,
            semester: data.user.semester,
            section: data.user.section,
          }
          : user,
      ))
      setMessage(`Updated ${data.user.name}’s enrollment cohort.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update this student cohort.'))
    } finally {
      setSavingCohort(false)
    }
  }

  async function createDepartment(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    try {
      const { data } = await portalApi.createDepartment({ name: departmentName, code: departmentCode })
      setDepartments((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)))
      setNewSection((current) => ({ ...current, departmentId: current.departmentId || data._id }))
      setNewSubject((current) => ({ ...current, department: current.department || data.name }))
      setDepartmentName('')
      setDepartmentCode('')
      setMessage('Department created.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to create the department.'))
    }
  }

  async function toggleDepartment(department) {
    try {
      const { data } = await portalApi.updateDepartment(department._id, { active: !department.active })
      setDepartments((current) => current.map((entry) => entry._id === data._id ? data : entry))
      setMessage(`${data.name} ${data.active ? 'activated' : 'deactivated'}.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update this department.'))
    }
  }

  async function createSection(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    try {
      const { data } = await portalApi.createSection(newSection)
      setSections((current) => [...current, { ...data, departmentId: departments.find((item) => item._id === data.departmentId) }])
      setNewSection((current) => ({ ...current, name: '' }))
      setMessage('Section created.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to create the section.'))
    }
  }

  async function toggleSection(section) {
    try {
      const { data } = await portalApi.updateSection(section._id, { active: !section.active })
      const department = departments.find((entry) => entry._id === String(data.departmentId)) || section.departmentId
      setSections((current) => current.map((entry) => entry._id === data._id ? { ...data, departmentId: department } : entry))
      setMessage(`${section.name} ${data.active ? 'activated' : 'deactivated'}.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update this section.'))
    }
  }

  async function createSubject(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    try {
      const subjectUpdates = {
        ...newSubject,
        credits: Number(newSubject.credits),
        facultyIds,
      }
      const { data } = editingSubjectId
        ? await portalApi.updateSubject(editingSubjectId, subjectUpdates)
        : await portalApi.createSubject(subjectUpdates)
      const updatedSubject = populateFaculty(data)
      setSubjects((current) => editingSubjectId
        ? current.map((subject) => subject._id === editingSubjectId ? updatedSubject : subject)
        : [...current, updatedSubject])
      setNewSubject({ code: '', name: '', department: '', year: '', semester: '', section: '', credits: '0' })
      setFacultyIds([])
      setEditingSubjectId('')
      setMessage(editingSubjectId ? 'Subject updated.' : 'Subject created and faculty assigned.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to save the subject.'))
    }
  }

  function editSubject(subject) {
    setEditingSubjectId(subject._id)
    setNewSubject({
      code: subject.code,
      name: subject.name,
      department: subject.department,
      year: subject.year || '',
      semester: subject.semester || '',
      section: subject.section || '',
      credits: String(subject.credits ?? 0),
    })
    setFacultyIds((subject.facultyIds || []).map((item) => String(item._id || item.id || item)))
    document.getElementById('subject-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  function cancelSubjectEdit() {
    setEditingSubjectId('')
    setNewSubject({ code: '', name: '', department: '', year: '', semester: '', section: '', credits: '0' })
    setFacultyIds([])
  }

  async function toggleSubject(subject) {
    try {
      const { data } = await portalApi.updateSubject(subject._id, { active: !subject.active })
      setSubjects((current) => current.map((item) => item._id === data._id ? populateFaculty(data) : item))
      setMessage(`${subject.name} ${data.active ? 'activated' : 'deactivated'}.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update this subject.'))
    }
  }

  async function loadTimetable(userId) {
    setSelectedUserId(userId)
    if (!userId) {
      setTimetable(blankSchedule())
      return
    }
    setError('')
    try {
      const { data } = await portalApi.adminTimetable(userId)
      const loaded = blankSchedule()
      data.timetable.forEach((entry) => {
        if (DAYS.includes(entry.day)) loaded[entry.day] = entry.slots || []
      })
      setTimetable(loaded)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to load this timetable.'))
    }
  }

  function updateSlot(index, field, value) {
    setTimetable((current) => ({
      ...current,
      [timetableDay]: current[timetableDay].map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, [field]: value } : slot,
      ),
    }))
  }

  async function saveTimetable() {
    if (!selectedUserId) return
    setError('')
    setMessage('')
    setSaving(true)
    try {
      await portalApi.updateAdminTimetable(selectedUserId, {
        day: timetableDay,
        slots: timetable[timetableDay],
      })
      setMessage(`${timetableUser?.name || 'Student'}’s ${timetableDay} timetable was saved.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to save this timetable.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="py-16 text-center text-sm text-slate-500" role="status">Loading administration tools…</p>

  return (
    <div className="space-y-6">
      {error && <MessageBox variant="error">{error}</MessageBox>}
      {message && <MessageBox variant="success">{message}</MessageBox>}

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">PEOPLE</p>
          <CardTitle className="mt-2 text-lg">Students and faculty</CardTitle>
          <p className="mt-1 text-sm text-slate-500">Accounts register themselves; use this screen to assign staff roles.</p>
        </CardHeader>
        <CardContent>
          {users.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[54rem] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="py-2">Name</th><th>Email</th><th>Roll / ID</th><th>Department</th><th>Year / semester</th><th>Role</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td className="py-3 font-medium text-slate-800">{user.name}</td>
                      <td>{user.email}</td>
                      <td>{user.rollNumber}</td>
                      <td>{user.department}</td>
                      <td>{user.year} / {user.semester}</td>
                      <td>
                        <select
                          aria-label={`Role for ${user.name}`}
                          value={user.role}
                          onChange={(event) => changeRole(user.id, event.target.value)}
                          className="rounded-lg border border-slate-300 px-2 py-1.5"
                        >
                          <option value="student">Student</option>
                          <option value="faculty">Faculty</option>
                          <option value="clubCoordinator">Club Coordinator</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-500">No accounts are available.</p>}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">Assign or transfer a student cohort</h3>
            <p className="mt-1 text-sm text-slate-500">
              Student enrollment details are verified against active departments and sections.
            </p>
            <form onSubmit={saveStudentCohort} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <SelectField
                id="cohort-student"
                label="Student account"
                value={selectedCohortUserId}
                onChange={(event) => chooseCohortStudent(event.target.value)}
                required
              >
                <option value="">Select a student</option>
                {students.map((student) => (
                  <option key={student.id} value={student.id}>{student.name} · {student.rollNumber}</option>
                ))}
              </SelectField>
              <SelectField
                id="cohort-department"
                label="Active department"
                value={cohortForm.departmentId}
                onChange={(event) => setCohortForm((current) => ({
                  ...current,
                  departmentId: event.target.value,
                  section: '',
                }))}
                required
              >
                <option value="">Select a department</option>
                {departments.filter((department) => department.active).map((department) => (
                  <option key={department._id} value={department._id}>{department.name}</option>
                ))}
              </SelectField>
              <Input
                label="Year"
                value={cohortForm.year}
                onChange={(event) => setCohortForm((current) => ({
                  ...current,
                  year: event.target.value,
                  section: '',
                }))}
                maxLength={20}
                required
              />
              <Input
                label="Semester"
                value={cohortForm.semester}
                onChange={(event) => setCohortForm((current) => ({
                  ...current,
                  semester: event.target.value,
                  section: '',
                }))}
                maxLength={20}
                required
              />
              <SelectField
                id="cohort-section"
                label="Active section"
                value={cohortForm.section}
                onChange={(event) => setCohortForm((current) => ({ ...current, section: event.target.value }))}
                required
              >
                <option value="">Select a section</option>
                {availableCohortSections.map((section) => (
                  <option key={section._id} value={section.name}>{section.name}</option>
                ))}
              </SelectField>
              <div className="flex items-end">
                <Button
                  type="submit"
                  disabled={savingCohort || !selectedCohortUserId || !availableCohortSections.some((section) => section.name === cohortForm.section)}
                >
                  {savingCohort ? 'Saving cohort…' : 'Save student cohort'}
                </Button>
              </div>
            </form>
            {selectedCohortUserId && !availableCohortSections.length && (
              <p className="mt-2 text-xs text-amber-700">
                No active section matches the selected department, year, and semester.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">ORGANIZATION</p>
            <CardTitle className="mt-2 text-lg">Departments</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={createDepartment} className="grid gap-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
              <Input label="Department name" value={departmentName} onChange={(event) => setDepartmentName(event.target.value)} required maxLength={100} />
              <Input label="Code" value={departmentCode} onChange={(event) => setDepartmentCode(event.target.value.toUpperCase())} required maxLength={20} />
              <Button type="submit">Add</Button>
            </form>
            <div className="divide-y divide-slate-100">
              {departments.map((department) => (
                <div key={department._id} className="flex items-center justify-between gap-3 py-3">
                  <span><strong className="text-sm text-slate-800">{department.name}</strong><span className="ml-2 text-xs text-slate-500">{department.code} · {department.active ? 'Active' : 'Inactive'}</span></span>
                  <Button type="button" size="sm" variant="secondary" onClick={() => toggleDepartment(department)}>{department.active ? 'Deactivate' : 'Activate'}</Button>
                </div>
              ))}
              {!departments.length && <p className="py-3 text-sm text-slate-500">Add your college departments to enable structured registration.</p>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">COHORTS</p>
            <CardTitle className="mt-2 text-lg">Sections</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={createSection} className="grid gap-3 sm:grid-cols-2">
              <SelectField id="section-department" label="Department" value={newSection.departmentId} onChange={(event) => setNewSection((current) => ({ ...current, departmentId: event.target.value }))} required>
                <option value="">Select department</option>
                {departments.filter((department) => department.active).map((department) => <option key={department._id} value={department._id}>{department.name}</option>)}
              </SelectField>
              <Input label="Section name" value={newSection.name} onChange={(event) => setNewSection((current) => ({ ...current, name: event.target.value }))} required maxLength={30} />
              <Input label="Year" value={newSection.year} onChange={(event) => setNewSection((current) => ({ ...current, year: event.target.value }))} required maxLength={20} />
              <Input label="Semester" value={newSection.semester} onChange={(event) => setNewSection((current) => ({ ...current, semester: event.target.value }))} required maxLength={20} />
              <Button type="submit" className="sm:col-span-2">Add section</Button>
            </form>
            <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto">
              {sections.map((section) => (
                <div key={section._id} className="flex items-center justify-between gap-3 py-3">
                  <span className="text-sm text-slate-800">{section.departmentId?.name} · {section.name}<span className="block text-xs text-slate-500">Year {section.year}, semester {section.semester} · {section.active ? 'Active' : 'Inactive'}</span></span>
                  <Button type="button" size="sm" variant="secondary" onClick={() => toggleSection(section)}>{section.active ? 'Deactivate' : 'Activate'}</Button>
                </div>
              ))}
              {!sections.length && <p className="py-3 text-sm text-slate-500">No sections configured.</p>}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">ACADEMICS</p>
          <CardTitle className="mt-2 text-lg">Subjects and faculty assignments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <form id="subject-form" onSubmit={createSubject} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input label="Subject code" value={newSubject.code} onChange={(event) => setNewSubject((current) => ({ ...current, code: event.target.value }))} required maxLength={30} />
            <Input label="Subject name" value={newSubject.name} onChange={(event) => setNewSubject((current) => ({ ...current, name: event.target.value }))} required maxLength={120} />
            <SelectField id="subject-department" label="Department" value={newSubject.department} onChange={(event) => setNewSubject((current) => ({ ...current, department: event.target.value }))} required>
              <option value="">Select department</option>
              {departments.filter((department) => department.active).map((department) => <option key={department._id} value={department.name}>{department.name}</option>)}
            </SelectField>
            <SelectField id="subject-faculty" label="Assigned faculty (optional)" multiple value={facultyIds} onChange={(event) => setFacultyIds(Array.from(event.target.selectedOptions, (option) => option.value))} className="min-h-24">
              {faculty.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}
            </SelectField>
            <Input label="Year (optional)" value={newSubject.year} onChange={(event) => setNewSubject((current) => ({ ...current, year: event.target.value }))} maxLength={20} />
            <Input label="Semester (optional)" value={newSubject.semester} onChange={(event) => setNewSubject((current) => ({ ...current, semester: event.target.value }))} maxLength={20} />
            <Input label="Section (optional)" value={newSubject.section} onChange={(event) => setNewSubject((current) => ({ ...current, section: event.target.value }))} maxLength={30} />
            <Input label="Credits" type="number" min="0" max="30" step="any" value={newSubject.credits} onChange={(event) => setNewSubject((current) => ({ ...current, credits: event.target.value }))} />
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
              <Button type="submit">{editingSubjectId ? 'Save subject changes' : 'Create subject'}</Button>
              {editingSubjectId && <Button type="button" variant="secondary" onClick={cancelSubjectEdit}>Cancel edit</Button>}
            </div>
          </form>
          {subjects.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2">Code</th><th>Subject</th><th>Department / cohort</th><th>Faculty</th><th>Status</th><th /></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {subjects.map((subject) => (
                    <tr key={subject._id}>
                      <td className="py-3 font-medium">{subject.code}</td>
                      <td>{subject.name}</td>
                      <td>{subject.department}<span className="block text-xs text-slate-500">{[subject.year && `Year ${subject.year}`, subject.semester && `Sem ${subject.semester}`, subject.section].filter(Boolean).join(' · ') || 'All cohorts'}</span></td>
                      <td>{subject.facultyIds?.map((item) => item.name).join(', ') || 'Unassigned'}</td>
                      <td>{subject.active ? 'Active' : 'Inactive'}</td>
                      <td>
                        <div className="flex gap-2">
                          <Button type="button" size="sm" variant="secondary" onClick={() => editSubject(subject)}>Edit</Button>
                          <Button type="button" size="sm" variant="secondary" onClick={() => toggleSubject(subject)}>{subject.active ? 'Deactivate' : 'Activate'}</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-500">No subjects created.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">SCHEDULES</p>
          <CardTitle className="mt-2 text-lg">Manage a student timetable</CardTitle>
          <p className="mt-1 text-sm text-slate-500">This updates the same timetable used by student dashboards and existing email reminders.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField id="timetable-user" label="Student account" value={selectedUserId} onChange={(event) => loadTimetable(event.target.value)}>
              <option value="">Select an account</option>
              {users.filter((user) => user.role === 'student').map((user) => <option key={user.id} value={user.id}>{user.name} · {user.rollNumber}</option>)}
            </SelectField>
            <SelectField id="timetable-day" label="Day" value={timetableDay} onChange={(event) => setTimetableDay(event.target.value)}>
              {DAYS.map((day) => <option key={day} value={day}>{day}</option>)}
            </SelectField>
          </div>
          {selectedUserId && (
            <>
              <div className="space-y-3">
                {timetable[timetableDay].map((slot, index) => (
                  <div key={`${timetableDay}-${index}`} className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-3">
                    <Input label="Subject" value={slot.subject} onChange={(event) => updateSlot(index, 'subject', event.target.value)} maxLength={120} />
                    <Input label="Start time" type="time" value={slot.startTime} onChange={(event) => updateSlot(index, 'startTime', event.target.value)} />
                    <Input label="End time" type="time" value={slot.endTime} onChange={(event) => updateSlot(index, 'endTime', event.target.value)} />
                    <Input label="Faculty" value={slot.faculty || ''} onChange={(event) => updateSlot(index, 'faculty', event.target.value)} maxLength={100} />
                    <Input label="Building" value={slot.building || ''} onChange={(event) => updateSlot(index, 'building', event.target.value)} maxLength={100} />
                    <Input label="Room" value={slot.roomNo || ''} onChange={(event) => updateSlot(index, 'roomNo', event.target.value)} maxLength={100} />
                    <Button type="button" variant="danger" size="sm" className="sm:col-span-3" onClick={() => setTimetable((current) => ({ ...current, [timetableDay]: current[timetableDay].filter((_, slotIndex) => slotIndex !== index) }))}>Remove class</Button>
                  </div>
                ))}
                {!timetable[timetableDay].length && <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">No classes for this day.</p>}
              </div>
              <div className="flex flex-wrap justify-between gap-3">
                <Button type="button" variant="secondary" onClick={() => setTimetable((current) => ({ ...current, [timetableDay]: [...current[timetableDay], { startTime: '09:00', endTime: '09:50', subject: '', faculty: '', building: '', roomNo: '' }] }))}>Add class</Button>
                <Button type="button" onClick={saveTimetable} disabled={saving}>{saving ? 'Saving…' : 'Save day timetable'}</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export function AdminManagementPage() {
  const { user } = useAuth()
  if (user?.role !== 'admin') {
    return <MessageBox variant="error">Administrator access is required.</MessageBox>
  }
  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-brand-700">PORTAL ADMINISTRATION</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">College management</h1>
        <p className="mt-2 text-sm text-slate-600">Manage roles, cohorts, subjects, faculty assignments, and student timetables.</p>
      </header>
      <AdminManagement />
    </div>
  )
}
