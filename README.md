# ClassPulse

> A role-based campus portal that keeps students, faculty, administrators and club coordinators in sync: timetables, attendance, marks, fees, assignments, announcements, and club events with email notifications.

Built with the **MERN stack** (MongoDB, Express.js, React, Node.js).

## Problem statement

Student information in many colleges is scattered across spreadsheets, notice boards and chat groups. Students miss class changes and deadlines, faculty repeat manual attendance and marks work, and administrators lack one place to manage fees and academic structure.

ClassPulse puts each role's daily workflow in one authenticated web app, enforces who may see or change what on the server, and sends reminders so important changes are not missed.

## Screenshots

All images below are real captures of the running React application, taken in an earlier session in a headless browser against the synthetic demo data produced by `npm run seed:demo` (no real people or emails). They were not re-captured in the final consolidation pass.

| Sign in | Student dashboard | Student dashboard (mobile, 390 px) |
|---|---|---|
| ![Login](docs/screenshots/login-desktop.png) | ![Student dashboard](docs/screenshots/student-dashboard-desktop.png) | ![Mobile dashboard](docs/screenshots/student-dashboard-mobile.png) |

| Assignments (student) | Attendance (student) | Events (student, mobile) |
|---|---|---|
| ![Assignments](docs/screenshots/student-assignments-desktop.png) | ![Attendance](docs/screenshots/student-attendance-desktop.png) | ![Events mobile](docs/screenshots/student-events-mobile.png) |

| Attendance (faculty) | Marks (faculty) | Management (admin) |
|---|---|---|
| ![Faculty attendance](docs/screenshots/faculty-attendance-desktop.png) | ![Faculty marks](docs/screenshots/faculty-marks-desktop.png) | ![Admin management](docs/screenshots/admin-management-desktop.png) |

| Fees (admin) | Club dashboard (coordinator) |
|---|---|
| ![Admin fees](docs/screenshots/admin-fees-desktop.png) | ![Club dashboard](docs/screenshots/coordinator-clubs-desktop.png) |

> A hosted demo link and a short screen recording are **not** included yet; add them here once you have recorded/deployed them (see [docs/GITHUB_SUBMISSION.md](docs/GITHUB_SUBMISSION.md)).

## Features

**Students** – personal dashboard (attendance %, CGPA, latest mark, due work, pending fees) · weekly timetable with class and room-change reminders by email · attendance summaries with "classes to reach 75%" · published marks and grades · fee records, payment reference submission and receipt upload · assignment viewing and file submission (with resubmission when allowed) · announcements and in-app notifications · club membership and event registration.

**Faculty** – assigned-subject roster · attendance sessions · bulk and individual marks entry (draft vs. published) · assignment creation, submission review, marking and feedback · announcements to their own subjects.

**Administrators** – departments, sections, subjects and faculty assignment · role management (with last-admin protection) · fee creation and payment verification · grading schemes · reports · announcements to any audience · club oversight.

**Club coordinators** – create and manage clubs and events, view registrations and attendance, analytics, and automatic event announcement emails (without exposing student email addresses).

**Cross-cutting** – session authentication with server-side role checks on every API · input validation and consistent JSON error responses · password reset by single-use hashed tokens · rate-limited authentication endpoints · file uploads validated by extension *and* file signature, stored in MongoDB GridFS · responsive cream/beige/white/black UI.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router 7, Vite, Tailwind CSS 3, Axios, React Hook Form + Yup |
| Backend | Node.js ≥ 22.12, Express 4, express-session + connect-mongo, bcryptjs, node-cron, Nodemailer |
| Database | MongoDB with Mongoose 9 (GridFS for files, sessions in MongoDB) |
| Testing | Jest 30, Supertest; headless-browser checks with Selenium |
| Tooling | Oxlint (client), npm |

## Architecture (summary)

A single Express process serves the JSON API under `/api` **and** the compiled React app, so there is one origin and no CORS configuration is needed. Routes are split by feature module; authorization helpers and services are separate from route handlers. See **[ARCHITECTURE.md](ARCHITECTURE.md)** for diagrams, data models and request flow.

```
ClassPulse_Final_Submission/
├── server.js              # app wiring, auth routes, startup/jobs
├── routes/                # feature routers (portal, attendance, marks, fees, assignments, announcements, clubs, catalog, admin)
├── models/portal.js       # Mongoose models for the portal domain
├── auth/                  # role middleware, session versioning
├── middleware/            # error handler, rate limiter, security headers
├── services/              # file storage (GridFS), notifications, demo DB guard, validation helpers
├── scripts/               # seed-demo.js, set-role.js
├── tests/                 # unit, auth, integration, demo-database tests
├── client/                # React app (src/pages, components, auth, services, validation)
└── docs/screenshots/      # real screenshots used in this README
```

## Getting started

### Prerequisites
- Node.js 22.12+ and npm
- MongoDB **running as a replica set** (MongoDB Atlas free tier is one). Event registration and payment verification use transactions, which a standalone `mongod` rejects — the API then answers `503` with an explanatory message.
- Optional: a Gmail account with an [App Password](https://support.google.com/accounts/answer/185833) for reminder/reset emails.

### 1. Install
```bash
git clone <your-repository-url>
cd <repository-folder>
npm install
npm install --prefix client
```

### 2. Configure environment
```bash
cp .env.example .env       # then edit .env; never commit it
```
Placeholders in `.env.example`:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Application database connection string |
| `MONGODB_TEST_URI` | **Separate** database for integration tests; name must contain `test` |
| `SESSION_SECRET` | ≥ 32 random characters (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `FRONTEND_URL` | Public app URL (HTTPS in production) used in reset links |
| `EMAIL_USER`, `EMAIL_PASS` | Gmail sender and app password |
| `PORT`, `NODE_ENV`, `MAX_UPLOAD_BYTES` | Optional runtime settings |
| `LOGIN_RATE_LIMIT_MAX` … | Optional rate-limit tuning |

Local single-node replica set (for development):
```bash
mongod --dbpath ./data --replSet rs0 --bind_ip 127.0.0.1
# once, in another terminal:  mongosh --eval 'rs.initiate()'
```

### 3. Run the backend
```bash
npm run dev        # nodemon, http://localhost:3000
```

### 4. Run the frontend (development)
```bash
cd client
npm run dev        # Vite, http://localhost:5173 — proxies /api to :3000
```

### 5. Production-style run
```bash
npm run build      # builds client/dist
NODE_ENV=production npm start
```
Express then serves API and UI from one origin. Health check: `GET /api/health`.

### 6. Try it with demo data (isolated database)
> Commands use bash syntax. In Windows PowerShell write `$env:NAME = 'value'` instead of `export NAME=value`.

```bash
export DEMO_MONGODB_URI='mongodb://127.0.0.1:27017/classpulse_demo?replicaSet=rs0'
export MONGODB_URI="$DEMO_MONGODB_URI" CLASSPULSE_DEMO_MODE=true
export DEMO_SEED_PASSWORD='<choose-a-strong-password>'
npm run seed:demo        # prints the demo login emails
```
The seeder refuses any database whose name does not end in `_demo`, refuses `NODE_ENV=production`, and never drops data. `npm run reset:demo` removes only what it seeded.

### Creating the first administrator
Public registration only creates students. Promote an existing account from a trusted machine:
```bash
node scripts/set-role.js existing-user@example.edu admin
```

## Running tests

```bash
npm test                 # unit + auth tests (no database needed)
npm run test:db          # integration suites (needs MONGODB_TEST_URI → isolated replica-set DB)
npm run lint             # client lint (Oxlint)
npm run build            # client production build
```
`test:db` runs `test:integration`, `test:clubs` and `test:workflows`. The scripts set `NODE_OPTIONS=--experimental-vm-modules`, which the MongoDB driver needs under Jest. A separate `npm run test:reminders` sends **real emails** and needs Gmail credentials; it is optional. Details and results: **[TESTING_REPORT.md](TESTING_REPORT.md)**.

## API documentation
See **[API_DOCUMENTATION.md](API_DOCUMENTATION.md)** for every route, method, required role and common errors.

## Deployment
See **[DEPLOYMENT.md](DEPLOYMENT.md)** (Render / Railway, environment variables, MongoDB Atlas, SMTP, backups). Build command: `npm ci --include=dev && npm ci --prefix client --include=dev && npm run build`; start command: `npm start`; health check: `/api/health`.

## Security notes
bcrypt password hashing · HTTP-only, SameSite=Lax (Secure in production) session cookies backed by MongoDB · server-side role checks · type-checked request bodies (no NoSQL operator injection through JSON bodies) · rate limiting on sign-in/registration/password reset · baseline security headers · upload extension + signature validation · secrets only via environment variables. Remaining gaps are listed honestly in **[KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)**.

## Known limitations
Summarised in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) (e.g. in-memory rate limiter, no CSP, no React component tests, replica set required).

## AI development experience

### Code0 (Frigga VS Code extension)
> **Author to complete.** This section must describe only work that was genuinely done with Code0. Follow the plan in [CODE0_ACTIVITY_LOG.md](CODE0_ACTIVITY_LOG.md), perform 3–5 tasks in Code0, then record for each: the prompt, how it helped, what you verified yourself, and the outcome — with screenshots as evidence. Nothing below is a claim about Code0 until you fill it in.

| # | Task | Status |
|---|---|---|
| 1 | Understand the ClassPulse architecture | ☐ not yet performed |
| 2 | Review/improve a React component | ☐ not yet performed |
| 3 | Create/improve an Express API | ☐ not yet performed |
| 4 | Review MongoDB integration | ☐ not yet performed |
| 5 | Debug/test a workflow | ☐ not yet performed |

### Other AI assistance (disclosed)
Claude (Anthropic) was used to consolidate three earlier versions into this one, remove the legacy duplicate UI, run the verification in TESTING_REPORT.md, and earlier to audit the project, harden security (rate limiting, security headers, case-insensitive account lookup, protected diagnostic endpoint), add integration tests, fix test-runner configuration, and draft documentation. Every change is listed in [CODE0_ACTIVITY_LOG.md](CODE0_ACTIVITY_LOG.md#changes-made-with-claude-not-code0). The author is responsible for understanding and being able to explain all of it.

## License
Add a license of your choice before publishing (none is included yet).
