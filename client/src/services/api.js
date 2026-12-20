import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response?.status === 401 &&
      error.config?.url !== '/login' &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new Event('classpulse:unauthorized'))
    }

    return Promise.reject(error)
  },
)

export const authApi = {
  login: (credentials) => api.post('/login', credentials),
  register: (registration) => api.post('/register', registration),
  requestPasswordReset: (email) => api.post('/forgot-password', { email }),
  resetPassword: (token, password) =>
    api.post('/reset-password', { token, password }),
  profile: () => api.get('/profile'),
  updateProfile: (updates) => api.patch('/profile', updates),
  logout: () => api.post('/logout'),
  deleteAccount: () => api.delete('/delete-account'),
  timetable: () => api.get('/timetable'),
  saveTimetableDay: (day, slots) => api.post('/timetable', { day, slots }),
  settings: () => api.get('/settings'),
  saveSettings: (settings) => api.post('/settings', settings),
}

export const portalApi = {
  subjects: () => api.get('/portal/subjects'),
  createSubject: (subject) => api.post('/portal/subjects', subject),
  updateSubject: (subjectId, updates) =>
    api.patch(`/portal/subjects/${subjectId}`, updates),
  departments: () => api.get('/portal/departments'),
  createDepartment: (department) => api.post('/portal/departments', department),
  updateDepartment: (departmentId, updates) =>
    api.patch(`/portal/departments/${departmentId}`, updates),
  sections: (filters) => api.get('/portal/sections', { params: filters }),
  createSection: (section) => api.post('/portal/sections', section),
  updateSection: (sectionId, updates) =>
    api.patch(`/portal/sections/${sectionId}`, updates),
  users: (role) => api.get('/portal/users', { params: role ? { role } : {} }),
  updateUserRole: (userId, role) =>
    api.patch(`/portal/users/${userId}/role`, { role }),
  updateUserCohort: (userId, cohort) =>
    api.patch(`/portal/users/${userId}/cohort`, cohort),
  attendanceSummary: () => api.get('/portal/attendance/summary'),
  attendanceRoster: (subjectId) =>
    api.get(`/portal/attendance/roster/${subjectId}`),
  saveAttendanceSession: (session) =>
    api.post('/portal/attendance/sessions', session),
  attendanceReports: (filters) =>
    api.get('/portal/attendance/reports', { params: filters }),
  marksSummary: (semester) =>
    api.get('/portal/marks/summary', { params: semester ? { semester } : {} }),
  marksReports: (filters) =>
    api.get('/portal/marks/reports', { params: filters }),
  saveMarks: (records) => api.post('/portal/marks/bulk', { records }),
  updateMark: (markId, updates) =>
    api.patch(`/portal/marks/${markId}`, updates),
  gradingSchemes: () => api.get('/portal/marks/grading-schemes'),
  createGradingScheme: (scheme) =>
    api.post('/portal/marks/grading-schemes', scheme),
  fees: (studentId) =>
    api.get('/portal/fees', { params: studentId ? { studentId } : {} }),
  payments: () => api.get('/portal/fees/payments'),
  createFee: (fee) => api.post('/portal/fees', fee),
  updateFee: (feeId, updates) => api.patch(`/portal/fees/${feeId}`, updates),
  submitPayment: (feeId, payment) =>
    api.post(`/portal/fees/${feeId}/payments`, payment),
  updatePayment: (paymentId, updates) =>
    api.patch(`/portal/fees/payments/${paymentId}`, updates),
  uploadReceipt: (paymentId, file) =>
    api.put(`/portal/fees/payments/${paymentId}/receipt`, file, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
      },
    }),
  downloadReceipt: (paymentId) =>
    api.get(`/portal/fees/payments/${paymentId}/receipt`, { responseType: 'blob' }),
  assignments: () => api.get('/portal/assignments'),
  announcements: () => api.get('/portal/announcements'),
  createAnnouncement: (announcement) => api.post('/portal/announcements', announcement),
  notifications: (unreadOnly) =>
    api.get('/portal/notifications', { params: unreadOnly ? { unreadOnly: true } : {} }),
  markNotificationRead: (notificationId) =>
    api.patch(`/portal/notifications/${notificationId}/read`),
  markAllNotificationsRead: () => api.patch('/portal/notifications/read-all'),
  createAssignment: (assignment) => api.post('/portal/assignments', assignment),
  updateAssignment: (assignmentId, updates) =>
    api.patch(`/portal/assignments/${assignmentId}`, updates),
  uploadAssignmentReference: (assignmentId, file) =>
    api.put(`/portal/assignments/${assignmentId}/references`, file, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
      },
    }),
  downloadAssignmentReference: (assignmentId, fileId) =>
    api.get(`/portal/assignments/${assignmentId}/references/${fileId}`, { responseType: 'blob' }),
  submitAssignment: (assignmentId, file) =>
    api.put(`/portal/assignments/${assignmentId}/submission`, file, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
      },
    }),
  assignmentSubmissions: (assignmentId) =>
    api.get(`/portal/assignments/${assignmentId}/submissions`),
  evaluateSubmission: (submissionId, evaluation) =>
    api.patch(`/portal/assignments/submissions/${submissionId}/evaluation`, evaluation),
  downloadSubmission: (submissionId) =>
    api.get(`/portal/assignments/submissions/${submissionId}/file`, { responseType: 'blob' }),
  adminTimetable: (userId) => api.get(`/portal/admin/users/${userId}/timetable`),
  updateAdminTimetable: (userId, schedule) =>
    api.put(`/portal/admin/users/${userId}/timetable`, schedule),
}

export const catalogApi = {
  departments: () => api.get('/catalog/departments'),
  sections: (filters) => api.get('/catalog/sections', { params: filters }),
}

export const clubApi = {
  clubs: () => api.get('/clubs'),
  managedClubs: () => api.get('/clubs/managed'),
  createClub: (club) => api.post('/clubs', club),
  updateClub: (clubId, updates) => api.patch(`/clubs/${clubId}`, updates),
  archiveClub: (clubId) => api.delete(`/clubs/${clubId}`),
  joinClub: (clubId) => api.post(`/clubs/${clubId}/membership`),
  leaveClub: (clubId) => api.delete(`/clubs/${clubId}/membership`),
  analytics: (clubId) => api.get(`/clubs/${clubId}/analytics`),
  events: (filters) => api.get('/clubs/events', { params: filters }),
  myRegistrations: () => api.get('/clubs/events/mine'),
  createEvent: (event) => api.post('/clubs/events', event),
  updateEvent: (eventId, updates) => api.patch(`/clubs/events/${eventId}`, updates),
  deleteEvent: (eventId) => api.delete(`/clubs/events/${eventId}`),
  registerForEvent: (eventId) => api.post(`/clubs/events/${eventId}/registration`),
  cancelEventRegistration: (eventId) => api.delete(`/clubs/events/${eventId}/registration`),
  eventRegistrations: (eventId) => api.get(`/clubs/events/${eventId}/registrations`),
  setEventAttendance: (eventId, studentId, attended) =>
    api.patch(`/clubs/events/${eventId}/registrations/${studentId}/attendance`, { attended }),
}

export function getApiErrorMessage(error, fallback) {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.error || error.response?.data?.message
    if (message) return message
    if (error.code === 'ECONNABORTED') {
      return 'The request timed out. Please try again.'
    }
    if (!error.response) {
      return 'Unable to connect to classPulse. Check your connection and try again.'
    }
  }

  return fallback
}
