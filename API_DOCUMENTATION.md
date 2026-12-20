# ClassPulse API documentation

Base URL: same origin as the app (`http://localhost:3000` in development). All bodies are JSON unless noted.

## Conventions

- **Authentication:** session cookie `classpulse.sid` (HTTP-only, SameSite=Lax, Secure in production), created by `POST /api/login`. In clients, send credentials with every request (the bundled React client does this through Axios).
- **Roles:** `student`, `faculty`, `admin`, `clubCoordinator`. Roles are checked **on the server**; hiding a link in the UI is not a security control.
- **Errors:** always `{ "error": "<message>" }` with an appropriate status. Unexpected failures return a generic 500 message with no internals.

| Status | Meaning |
|---|---|
| 400 | Validation failed (bad type/length/ID/date) |
| 401 | Not signed in (or session invalidated) |
| 403 | Signed in but role/ownership not permitted |
| 404 | Resource not found, or not visible to the caller |
| 409 | Conflict (duplicate, closed registration, already exists) |
| 413 | Body or file too large |
| 429 | Rate limited; see `Retry-After` header |
| 503 | Feature needs MongoDB transactions (replica set) |

Rate limits (per process, in memory; tunable via env): failed sign-ins 10 / 15 min per IP + account · registration 100 / hour per IP · password-reset requests 5 / hour per IP + email · failed reset-token attempts 20 / hour per IP.

Legend for **Auth**: 🔓 public · 🔑 any signed-in user · 🎓 student · 👩‍🏫 faculty · 🛡 admin · 🎭 club coordinator.

---

## Account and session

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/register` | 🔓 | Create a **student** account. Body: `name, rollNumber, email, password, year, semester, department, section?`. Password needs ≥ 8 chars with upper, lower, digit, symbol. Email stored lower-case. `201`, `400`, `409`, `429` |
| POST | `/api/login` | 🔓 | Body: `username` (email or roll number, case-insensitive), `password`. `200` sets cookie · `401` · `429` after repeated failures |
| POST | `/api/logout` | 🔑 | Destroy the session |
| POST | `/api/forgot-password` | 🔓 | Body: `email`. Always returns the same success message (no account disclosure). `429` when repeated |
| POST | `/api/reset-password` | 🔓 | Body: `token` (64 hex), `password`. Token is single-use, expires in 1 h, invalidates existing sessions |
| GET | `/api/profile` | 🔑 | Current user |
| PATCH | `/api/profile` | 🔑 | Update `name, email, year, semester, department, section` |
| DELETE | `/api/delete-account` | 🔑 | Delete the signed-in account, its timetable and settings |
| GET | `/api/health` | 🔓 | `200 {status:"ok"}` when MongoDB is connected, else `503` |
| GET | `/test-email` | 🔑 (🛡 only in production) | Sends a test email to the caller's own address |

## Timetable and settings

| Method | Route | Auth | Description |
|---|---|---|---|
| GET / POST | `/api/timetable` | 🔑 | Read / save the caller's weekly timetable |
| GET / POST | `/api/settings` | 🔑 | Read / save reminder preferences |
| GET | `/api/catalog/departments`, `/api/catalog/sections` | 🔓 | Active departments/sections for registration forms |
| GET / PUT | `/api/portal/admin/users/:userId/timetable` | 🛡 | Read / replace any user's timetable |

## Academic structure and users (`/api/portal`)

| Method | Route | Auth | Description |
|---|---|---|---|
| GET / POST | `/departments` | 🛡 | List / create (`name`, `code` 2–20 chars). `409` if duplicate |
| PATCH | `/departments/:departmentId` | 🛡 | Update / deactivate |
| GET / POST | `/sections` | 🛡 | List / create (`departmentId, name, year, semester`) |
| PATCH | `/sections/:sectionId` | 🛡 | Update / deactivate |
| GET | `/users` | 🛡 | List accounts |
| PATCH | `/users/:userId/role` | 🛡 | Body `{role}`. The last administrator cannot be demoted (`409`) |
| GET | `/subjects` | 🔑 | List subjects (scoped to caller) |
| POST / PATCH | `/subjects`, `/subjects/:subjectId` | 🛡 | Create / update; every `facultyIds` entry must have role `faculty` |

## Attendance (`/api/portal/attendance`)

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/summary` | 🔑 | Caller's attendance summary per subject |
| GET | `/roster/:subjectId` | 👩‍🏫 (assigned) / 🛡 | Students of the subject's cohort |
| POST | `/sessions` | 👩‍🏫 (assigned) / 🛡 | Body: `subjectId, date (YYYY-MM-DD), sessionKey?, records:[{studentId,status: present|absent|excused,note?}]`. Only roster students; ≤ 500 records |
| GET | `/reports` | 👩‍🏫 / 🛡 | Filtered reports (`from`, `to`, `subjectId`, `department`, `section`) |

## Marks (`/api/portal/marks`)

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/summary` | 🔑 | Student: **published** marks, grades, CGPA |
| GET | `/reports` | 👩‍🏫 / 🛡 | Subject/department reports |
| POST | `/bulk` | 👩‍🏫 (assigned) / 🛡 | `records:[{studentId,subjectId,semester,category,label,obtained,maximum,published?}]`, ≤ 500, `0 ≤ obtained ≤ maximum` |
| PATCH | `/:markId` | 👩‍🏫 (assigned) / 🛡 | Update `obtained, maximum, published, label` |
| GET / POST | `/grading-schemes` | 🔑 / 🛡 | List / create grading schemes |

## Fees (`/api/portal/fees`)

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/` | 🎓 / 🛡 | Student: own fees. Admin: all, optional `studentId` |
| POST | `/` | 🛡 | `studentId, semester, currency (ISO, e.g. INR), items:[{description,amount}], dueAt, note?` |
| PATCH | `/:feeId` | 🛡 | Update a fee |
| GET | `/payments` | 🎓 / 🛡 | Payment records |
| POST | `/:feeId/payments` | 🎓 (owner) | Record a payment `{amount, reference?}`; cannot exceed remaining balance (`409`) |
| PATCH | `/payments/:paymentId` | 🛡 | `{status: verified|rejected, note?}`. Uses a transaction (`503` on non-replica-set MongoDB) |
| PUT / GET | `/payments/:paymentId/receipt` | 🎓 owner / 🛡 | Upload (`application/octet-stream`, header `x-file-name`; PDF/PNG/JPG) / download |

## Assignments (`/api/portal/assignments`)

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/` | 🔑 | Role-scoped list (students see published, own cohort) |
| POST | `/` | 👩‍🏫 (assigned) / 🛡 | `subjectId,title,description,dueAt,maximumMarks,allowResubmission?,published?` |
| PATCH | `/:assignmentId` | 👩‍🏫 / 🛡 | Update |
| PUT / GET | `/:assignmentId/references[/:fileId]` | 👩‍🏫 / 🛡 / cohort | Upload / download reference files |
| PUT | `/:assignmentId/submission` | 🎓 (cohort) | Raw file body, header `x-file-name`. PDF/DOC/DOCX/RTF/TXT, ≤ `MAX_UPLOAD_BYTES`. `409` if resubmission not allowed |
| GET | `/:assignmentId/submissions` | 👩‍🏫 (assigned) / 🛡 | Submissions for marking |
| PATCH | `/submissions/:submissionId/evaluation` | 👩‍🏫 (assigned) / 🛡 | `{marks, feedback?}`, `marks ≤ maximumMarks` |
| GET | `/submissions/:submissionId/file` | owner / 👩‍🏫 / 🛡 | Download submission |

## Announcements and notifications (`/api/portal`)

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/announcements` | 🔑 | Announcements for the caller's audience |
| POST | `/announcements` | 👩‍🏫 (own subjects only) / 🛡 | `title, body, audience: all|department|section|subject`, plus targeting fields, `expiresAt?` |
| GET | `/notifications` | 🔑 | Caller's notifications |
| PATCH | `/notifications/read-all`, `/notifications/:notificationId/read` | 🔑 | Mark read (own only) |

## Clubs and events (`/api/clubs`)

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/` | 🔑 | Active clubs |
| GET | `/managed` | 🎭 / 🛡 | Clubs the caller manages |
| POST / PATCH / DELETE | `/`, `/:clubId` | 🎭 (own) / 🛡 | Create / update / archive. Archiving returns `409` while the club still has upcoming, non-deleted events (with a stricter message if they hold active registrations) |
| POST / DELETE | `/:clubId/membership` | 🎓 | Join / leave |
| GET | `/events`, `/events/mine` | 🔑 / 🎓 | Browse events / own registrations |
| POST / PATCH / DELETE | `/events`, `/events/:eventId` | 🎭 (own club) / 🛡 | Manage events (draft/published) |
| POST / DELETE | `/events/:eventId/registration` | 🎓 | Register / cancel (capacity and deadline enforced in a transaction) |
| GET | `/events/:eventId/registrations` | 🎭 / 🛡 | Roster (no student emails) |
| PATCH | `/events/:eventId/registrations/:studentId/attendance` | 🎭 / 🛡 | Mark event attendance |
| GET | `/:clubId/analytics` | 🎭 / 🛡 | Membership/participation totals |
