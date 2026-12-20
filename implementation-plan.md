# classPulse College Student Management Portal

## Architecture review

- **Client:** React 19, React Router 7, Vite 8, Tailwind CSS, Axios, React Hook
  Form, and Yup under `client/src`.
- **API/server:** Express 4 in `server.js` wires the existing session, MongoDB
  connection, SMTP transporter, and reminder scheduling. Portal and club APIs
  are implemented in `routes/`, persisted models in `models/`, and batched club
  event delivery in `services/`.
- **Database:** MongoDB via Mongoose. Existing `User`, `Timetable`, `Setting`,
  and `ReminderDelivery` models remain in place. Additive portal models cover
  departments, sections, subjects, faculty profiles, attendance, marks,
  grading schemes, fees/payments, assignments/submissions, announcements, and
  notifications, clubs, memberships, events, registrations, and event-email
  delivery status. Student identity remains the existing role-bearing `User`.
- **Authentication:** MongoDB-backed Express sessions with HttpOnly,
  SameSite=Lax cookies. Passwords are bcrypt-hashed, reset tokens are
  single-use hashes, and `authVersion` invalidates older sessions.
- **Current UI/routes:** React pages for login, registration, password reset,
  role-specific dashboards, timetable, settings, attendance, marks, fees,
  assignments, announcements, notifications, club management, event
  registration, and admin management. The earlier standalone HTML pages were removed in the final
  consolidation; the React app is the only UI.
- **Tests:** Jest unit/auth tests and MongoDB-backed integration tests. The
  old standalone Selenium kit was dropped in the final consolidation.
- **Current limitations:** MongoDB integration tests require a dedicated
  replica-set `MONGODB_TEST_URI`. Payment collection remains manual until a
  real payment provider is configured; no fake gateway is included. SMTP
  delivery failures and ambiguous outcomes are persisted; ambiguous outcomes
  are not automatically retried to avoid duplicate event announcements.

## Migration-safe design decisions

1. Keep the existing session authentication and API routes; do not migrate to
   JWT or replace the application.
2. Keep `student` as the default so existing accounts remain usable. Never
   permit public self-assignment of faculty/admin/coordinator roles; an
   operator-controlled bootstrap/promotion mechanism will provision the first
   admin.
3. Use referenced, timestamped MongoDB models and server-side authorization.
   Existing timetable and reminder records remain intact.
4. Store uploads in MongoDB GridFS with generated identifiers, strict
   size/type validation, and authenticated download routes; do not trust client
   filenames or paths.
5. Keep grading rules configurable in persisted academic configuration.
   Record currency on fee records and keep fee payments as auditable manual
   transactions; do not simulate a payment gateway.
6. Preserve empty states for records not yet entered. Do not invent student,
   attendance, grade, fee, or announcement data.

## Phased implementation

### Phase 1 — Inspection and plan

- Inventory existing app structure, schemas, API, auth, UI, documentation, and
  tests.
- Run backend tests, client lint, and client production build as a baseline.
- Record compatibility and configuration constraints.

### Phase 2 — Models and API foundations

- Add role-aware authorization and a secure first-admin provisioning path.
- Add validated, indexed Mongoose models for subjects, attendance, marks,
  grade scales, fees/payments, assignments/submissions, announcements, and
  notifications.
- Add GridFS upload/download support and module API foundations.
- Preserve existing user defaults, sessions, timetable routes, reminder
  scheduler, and reset flow.

### Phase 3 — Attendance and marks

- Add attendance reporting, date/subject filters, calendars/aggregations,
  shortage calculation, and faculty/admin marking permissions.
- Add marks entry/publication, bulk import endpoint, configurable grade
  calculation, and semester performance summaries. The assessment UI
  distinguishes internal sessionals/assignments/quizzes/midterms from the
  external semester examination category.

### Phase 4 — Fees

- Add fee schedules/breakdowns, manual payment records, receipt uploads and
  downloads, verification, balances/statuses, due-date reporting, and reminders.
- Leave payment-gateway integration disabled until a provider is configured.

### Phase 5 — Assignments

- Add assignment creation, reference uploads, authenticated submissions,
  resubmission policy, evaluation/feedback, and pending/submitted reports.

### Phase 6 — Faculty/admin

- Add role-specific management APIs and screens for people, departments,
  sections, subjects, timetable, attendance, marks, fees, and assignments.
- Enforce administrator/faculty scope on every write and report.
- **Implemented foundation:** Admins can assign account roles, manage
  departments/sections and subjects/faculty assignments, and update a
  student's existing timetable. Faculty and administrator dashboards summarize
  their assigned workloads and management records. Public registration uses
  active department and cohort section catalogs when configured; profile
  editing supports an optional section. Existing attendance, marks, fee, and
  assignment routes enforce staff/student permissions. The admin screen is
  available at `/management`.

### Phase 7 — Announcements and notifications

- Add department/section/subject audiences, read/unread state, notification
  center, and in-app reminders for deadlines and account-specific alerts.
- **Implemented foundation:** Role-scoped announcements can be published by
  admins and assigned faculty, with department, cohort, subject, and campus
  audiences. Notifications are private to each user and support read/unread
  actions. Attendance shortage alerts are generated after attendance updates;
  assignment deadlines (within 24 hours) and unpaid fees (within 7 days) are
  checked hourly and deduplicated. Notification generation errors are logged
  and surfaced.

### Phase 8 — Student dashboard and navigation

- Add responsive navigation and live student dashboard data for profile,
  timetable/countdown, attendance, published marks, assignments, fees, notices,
  notifications, and deadlines.
- **Implemented foundation:** The student dashboard now reads live attendance,
  published marks, pending assignments, fee balances, announcements, and unread
  notification counts from authenticated APIs, alongside the existing
  timetable and reminder settings.

### Phase 9 — Workflow tests

- Add focused model/API tests for validation, role boundaries, privacy,
  calculations, uploads, and CRUD workflows.
- Run existing session/timetable/reminder tests to protect compatibility.

### Phase 10 — Production readiness

- Run test suites, client lint/build, verify indexes and startup behavior, and
  document required environment configuration and deployment/storage limits.

## Baseline verification

- `npm test`: passed (one suite); two MongoDB integration suites skipped because
  `MONGODB_TEST_URI` is not configured.
- `npm run lint` in `client`: passed.
- `npm run build` in `client`: passed.

Database-backed portal tests require a dedicated `MONGODB_TEST_URI` whose
database name contains `test`. Real SMTP delivery and a payment provider are
not prerequisites for core portal workflows; fee payments are recorded
manually unless a gateway is explicitly configured later.

## Latest verification

- Backend `npm test`: 12 suites passed, 27 tests passed; three MongoDB
  integration suites (including the club API workflow) skipped because
  `MONGODB_TEST_URI` is not configured.
- Client Oxlint and the production build pass.
- Club email behavior is covered with a mocked SMTP sender; no real messages
  were sent. The existing backend process was not contacted or restarted;
  restart it when ready to activate the new API routes and worker.

  ## Club and event module extension

  - The existing session-backed `User` roles now include `clubCoordinator`;
    administrators assign this role through the existing role-management tools.
  - New Mongoose records cover clubs, active memberships, events, registrations,
    attendance, and per-student email delivery status. Membership and
    registration uniqueness are enforced by MongoDB indexes.
  - Authenticated APIs enforce coordinator ownership and administrator
    oversight. Students can browse and join clubs, register/cancel for events,
    and view their own registration history. Student emails are only read by the
    server-side email worker.
  - Draft events do not enqueue email. A draft-to-published transition creates
    a durable, batched email job; edits to published events do not enqueue a
    second notice. Failed delivery status is visible to managers. An SMTP send
    with an uncertain outcome is held for review rather than automatically
    retried.
  - Student and staff pages are available at `/clubs` and `/events`; the
    coordinator dashboard opens directly at `/clubs`.
