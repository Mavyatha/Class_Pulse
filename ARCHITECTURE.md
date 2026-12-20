# ClassPulse architecture

## Overview

ClassPulse is a monolithic MERN application: **one Express process** serves the JSON API (`/api/*`) and the compiled React single-page app, backed by MongoDB. A single origin means no CORS setup and simple cookie sessions.

```mermaid
flowchart LR
  B[Browser<br/>React SPA] -- HTTPS, session cookie --> E[Express server.js]
  subgraph Express
    SH[securityHeaders] --> J[express.json 32kb] --> S[express-session<br/>MongoStore] --> R[Routers]
    R --> EH[apiErrorHandler]
  end
  R --> M[(MongoDB<br/>collections + GridFS)]
  S --> M
  CRON[node-cron jobs<br/>class reminders, due notices,<br/>club event emails] --> M
  CRON --> SMTP[Gmail SMTP]
  E -. static .-> D[client/dist]
```

## Backend layers

| Layer | Location | Responsibility |
|---|---|---|
| Wiring & core routes | `server.js` | App setup, sessions, register/login/reset, profile, timetable, settings, scheduled jobs, startup |
| Feature routers | `routes/*.js` | One router per feature; each is a factory receiving `User` and the auth middleware |
| Authorization | `auth/authorization.js`, `services/portalAccess.js` | `createRequireRole`, "can this user manage this subject" and roster filters |
| Middleware | `middleware/` | `rateLimiter`, `securityHeaders`, `apiErrorHandler` (maps errors to safe JSON) |
| Services | `services/` | GridFS storage + upload validation, notification/email jobs, transaction helper, demo-DB guard |
| Models | `models/portal.js`, schemas in `server.js` | Mongoose schemas and indexes |

**Request flow:** security headers → JSON parsing (32 kB cap) → session lookup → route-level rate limiter (auth endpoints) → `requireLogin` → role check → input validation → Mongoose query → JSON response; unhandled errors reach `apiErrorHandler`, which never leaks internals.

## Authentication and authorization

- Passwords: bcrypt (cost 10). Policy enforced on register and reset.
- Sessions: HTTP-only, SameSite=Lax cookie (`Secure` in production), stored in MongoDB, 30-day lifetime. `authVersion` on the user invalidates all sessions after a password reset.
- Login regenerates the session ID (prevents fixation).
- Roles live on the `User` document and are re-read from the database on each protected request, so demotion takes effect immediately.
- Public registration can only create `student`.

| Capability | student | faculty | admin | clubCoordinator |
|---|---|---|---|---|
| Own timetable/profile/notifications | ✔ | ✔ | ✔ | ✔ |
| Own attendance, published marks, fees, assignments | ✔ | – | – | – |
| Mark attendance / enter marks / grade (assigned subjects) | – | ✔ | ✔ (all) | – |
| Create fees, verify payments, manage structure and roles | – | – | ✔ | – |
| Announce to all/department/section | – | – | ✔ | – |
| Announce to own subjects | – | ✔ | ✔ | – |
| Manage clubs/events | – | – | ✔ (all) | ✔ (own) |
| Join clubs, register for events | ✔ | – | – | – |

## Data model

```mermaid
erDiagram
  USER ||--o{ TIMETABLE : has
  USER ||--|| SETTING : has
  USER ||--o| FACULTYPROFILE : "faculty only"
  DEPARTMENT ||--o{ SECTION : contains
  SUBJECT }o--o{ USER : "facultyIds"
  SUBJECT ||--o{ ATTENDANCE : records
  SUBJECT ||--o{ MARK : records
  SUBJECT ||--o{ ASSIGNMENT : has
  USER ||--o{ ATTENDANCE : "student"
  USER ||--o{ MARK : "student"
  ASSIGNMENT ||--o{ SUBMISSION : receives
  USER ||--o{ SUBMISSION : submits
  USER ||--o{ FEE : owes
  FEE ||--o{ PAYMENT : "paid by"
  SUBJECT ||--o{ ANNOUNCEMENT : "audience=subject"
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ CLUB : coordinates
  CLUB ||--o{ CLUBMEMBERSHIP : has
  CLUB ||--o{ CLUBEVENT : hosts
  CLUBEVENT ||--o{ CLUBEVENTREGISTRATION : has
  CLUBEVENT ||--o{ CLUBEVENTEMAILDELIVERY : queues
```

Key integrity rules (enforced by unique indexes): one attendance record per student/subject/date/session; one submission per student/assignment; unique department name/code; unique section per cohort; unique subject per cohort; one membership per student/club. Files (assignment references, submissions, fee receipts) live in GridFS bucket `classpulse_files` with ownership metadata. Reminder deliveries are claimed atomically (and expire after 90 days) so multiple instances do not send duplicates.

**Transactions** are used where two documents must change together: event registration (capacity counter + registration) and payment verification (payment + fee balance). They require a replica set.

## Frontend

React 19 SPA (`client/src`): `App.jsx` (lazy-loaded routes, `ProtectedRoute`), `auth/` (context/hooks, session bootstrap), `services/api.js` (single Axios instance and typed helpers), `pages/` (one per feature, role-adaptive), `components/` (design-system primitives: `Card`, `Input`, `Button`, `MessageBox`, `AppShell` navigation filtered by role), `validation/` (Yup schemas). Tailwind implements the cream/beige/white/black theme. The React app is the only UI; the earlier standalone HTML pages were removed.

## Configuration and deployment

All configuration comes from environment variables (see `.env.example`). Production startup fails fast on a missing database URI, a short session secret, a non-HTTPS `FRONTEND_URL`, or missing SMTP settings. Deployment guides for Render/Railway are in `DEPLOYMENT.md`.
