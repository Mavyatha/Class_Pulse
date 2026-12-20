# ClassPulse assignment compliance audit

**Audit date:** 2026-12-20  
**Scope:** the requirements in the user's message, source code, tests, project documentation, and checks runnable in this workspace.  
**Status meanings:** **PASS** = verified by current source inspection or a command run here; **PARTIAL** = implementation evidence exists but a material part is missing or unverified; **FAIL** = an explicit requirement is not met; **NOT VERIFIED** = evidence could not be established in this environment.

> The original technical assignment handout itself was not present in the workspace. This audit uses the seven categories and detailed checks supplied in the request; any additional criteria in the original handout remain unverified.

## Executive finding

The project has a real, broad MERN implementation: React role-based pages, Express feature routers, Mongoose schemas, session authentication, file storage, notifications, and unit/integration test suites. In this environment, the frontend production build and lint and all 49 non-integration Jest tests pass.

**Not ready to submit as fully compliant yet.** The most important source-level risk is that student cohort attributes (department, year, semester, section) are self-asserted at registration and editable by any signed-in user, while those attributes determine access to cohort-scoped subjects, assignments, and announcements. Registration, login, APIs backed by MongoDB, and complete role workflows could not be exercised here because there is no configured MongoDB URI or local MongoDB service. The mandatory Code0 activities are still only plans.

No application behavior was changed during this audit. Dependencies were installed from the checked-in lockfiles to run checks; no credentials were read or exposed.

## Current checks run

Environment: Windows, Node.js **v24.14.1**, npm **11.11.0**. Neither dependency directory existed initially; `npm ci` and `npm ci --prefix client` completed successfully and each reported **0 vulnerabilities**.

| Check | Current result | Evidence / limitation |
|---|---|---|
| `npm test` | **PASS** | 15 suites, 49 tests passed. This script explicitly excludes `tests/integration/`. |
| `npm run lint` | **PASS** | Client Oxlint completed with no diagnostics. |
| `npm run build` | **PASS** | Vite production build completed; 121 modules transformed. |
| Database-backed integration tests | **NOT VERIFIED** | `MONGODB_TEST_URI` is unset and `127.0.0.1:27017` is unreachable. The integration suites were not run. |
| Live API / registration / login workflows | **NOT VERIFIED** | No database is available; no server or authenticated browser workflow was exercised. Integration test code exists but is not current execution evidence. |
| Browser rendering / responsive interaction | **NOT VERIFIED** | No browser interaction was performed in this audit. Responsive classes and screenshot files exist, but that does not verify rendering. |
| SMTP delivery | **NOT VERIFIED** | Not run; the reminder test can send real email and requires configured credentials. |
| Git history / remote / publication | **NOT VERIFIED** | This workspace is not a Git repository; tracked-file status, history, remote, and publication cannot be checked. |

`TESTING_REPORT.md` records earlier Linux/MongoDB test runs. Those are historical project documentation and were not reproduced in this Windows workspace; this report does not count them as current test results.

## 1. Application Development — 25%

| Requirement | Status | Source evidence and findings |
|---|---|---|
| React frontend is properly implemented | **PARTIAL** | `client/src/App.jsx` defines routed role-aware pages and lazy-loaded feature pages; `client/src/services/api.js` centralizes Axios calls; reusable form/card/navigation components exist. Production build and lint pass. No browser or user-flow verification was performed. |
| Node.js / Express backend works correctly | **PARTIAL** | `server.js` wires Express middleware, sessions, routes, static React assets, health check, and startup connection. Feature handlers are separated into `routes/`. Startup and HTTP behavior were not exercised because MongoDB is unavailable. |
| MongoDB integration | **PARTIAL** | Mongoose models and indexes are defined in `server.js` and `models/portal.js`; startup connects through `mongoose.connect`; sessions and uploads use MongoDB. No database was reachable in this audit. |
| Database operations actually work | **PARTIAL** | CRUD, aggregation, GridFS, and transaction logic are present across routes/services. Unit tests passed, but they do not establish database-backed behavior. Integration tests require the absent `MONGODB_TEST_URI`. |
| Registration and login | **PARTIAL** | `/api/register`, `/api/login`, password reset, session regeneration, bcrypt hashing, and rate limiters are implemented in `server.js`. The integration suite contains a registration/login workflow, but was not run here. |
| Main features work end-to-end | **PARTIAL** | Source covers timetables, attendance, marks, fees/manual payment records, assignments/submissions, announcements, notifications, and clubs/events. Several feature integration suites exist but cannot be run without MongoDB; no UI-to-API workflows were exercised. |
| APIs return correct responses | **PARTIAL** | Routes define success/error status codes and JSON shapes; `apiErrorHandler` maps common errors. Unit tests cover selected helpers/routes. Live response behavior is not verified here. |
| Input validation | **PARTIAL** | Validation exists in auth, timetable, attendance, marks, fee, upload, event, and management routes, with Yup validation on auth forms. API/database integration checks were not run. A cohort authorization gap is detailed below. |
| Appropriate error handling | **PARTIAL** | Feature handlers generally return safe JSON and log server failures; centralized error handling exists. Some outcomes such as unavailable email delivery are logged and intentionally return a generic reset response. Runtime error paths were not exercised. |
| User-friendly and responsive | **PARTIAL** | Loading/error/empty states, responsive Tailwind breakpoints, semantic labels, and mobile navigation exist. Screenshots are present under `docs/screenshots/`, but they are explicitly from an earlier run and no current browser check was done. |

## 2. Code Quality — 20%

| Requirement | Status | Source evidence and findings |
|---|---|---|
| Architecture / folder structure | **PASS** | Clear separation into `client/`, `routes/`, `models/`, `auth/`, `middleware/`, `services/`, `scripts/`, and `tests/`. |
| Readability / maintainability | **PARTIAL** | Feature routers and services have focused responsibilities and naming is generally consistent. `server.js` still combines core auth/profile/timetable routes, scheduled jobs, and email logic; several routes are large. |
| Reusable React components | **PASS** | Shared `Button`, `Card`, `Input`, `SelectField`, `MessageBox`, `AppShell`, and auth components are used across feature pages. |
| Backend separation of concerns | **PARTIAL** | Most feature APIs are separate routers, but core API and scheduler code remains concentrated in `server.js`. |
| Naming conventions | **PASS** | Feature and model names are mostly descriptive and consistent; there is some legacy capitalization in docs and package metadata. |
| Duplicate / unused code | **PARTIAL** | `client/src/components/Navbar.jsx` and template assets appear unused; `rg` found no references to Navbar beyond its own export. Confirm before deleting. No cleanup was made. |
| Security practices | **PARTIAL** | Positive controls include bcrypt, HTTP-only SameSite cookies, role checks, rate limits, upload signature checks, and safe error responses. Cohort authorization, case-insensitive uniqueness, state-changing GET logout, and the documented CSRF/CSP limitations need attention. |
| Environment-variable management | **PASS** | `.env.example` contains placeholders, `.env` is absent, `.gitignore` ignores `.env*` while allowing `.env.example`, and production config validates required variables. Git history and tracked files remain unverified. |
| Dependency configuration | **PASS** | Root/client lockfiles are present, `npm ci` succeeded, current install audits reported zero vulnerabilities, and Node runtime satisfies the declared minimum. |

## 3. Problem Solving — 15%

| Requirement | Status | Source evidence and findings |
|---|---|---|
| Practical problem addressed | **PASS** | README describes fragmented campus information and missed timetable changes/deadlines; the feature set targets those workflows. |
| Features solve the stated problem | **PARTIAL** | The source implements role-specific academic, fee, assignment, notice, notification, and event workflows. Full workflows were not verified against a running database. |
| Logical workflows | **PARTIAL** | Role-specific dashboards, faculty subject assignments, administrative setup, and student views are represented in routes and UI. Cohort identity is not authoritative, undermining the scoping model. |
| Edge cases | **PARTIAL** | Duplicate/capacity/deadline/invalid-file and transaction failure cases have code and tests. Database integration tests were unavailable; account deletion and case-variant duplicates have additional risks below. |
| Complete usable experience | **PARTIAL** | The app has a broad feature set and setup docs, but no current live demo verification, no tested local database configuration, no hosted demo, and no completed Code0 evidence. Payment records are intentionally manual, not gateway payments. |

## 4. Code0 AI Development Tool — 15%

| Requirement | Status | Evidence |
|---|---|---|
| `CODE0_ACTIVITY_LOG.md` present | **PASS** | The log is present and explicitly says no Code0 activity has been performed. |
| 3–5 activities documented as completed | **FAIL** | Five activities are proposed, but the status table marks every one “not performed”; there are no completed entries or evidence. |
| Each activity records task, Code0 help, independent verification, outcome | **FAIL** | The document provides suggested prompts, verification plans, expected outcomes, and a blank template, not actual Code0 assistance or outcomes. |
| Evidence supports Code0 claims | **FAIL** | No completed activity or screenshot evidence was found under `docs/code0/`. The README honestly says the section is incomplete and separately discloses other AI assistance. |

**Your participation required:** perform at least three real activities in the Code0 extension, independently inspect/test its output, capture genuine evidence, and fill the actual outcomes into the log and README. Do not represent this audit or other AI tools as Code0 work.

## 5. Testing and Debugging — 10%

| Requirement | Status | Evidence |
|---|---|---|
| Backend unit/auth tests | **PASS** | Current `npm test`: 15 suites / 49 tests passed. |
| Frontend tests | **FAIL** | No frontend test script or component/browser test suite is present in `client/package.json` or the project tree. |
| API tests | **NOT VERIFIED** | API integration tests exist, but this audit could not run them. |
| Database-backed tests | **NOT VERIFIED** | No `MONGODB_TEST_URI`; no local MongoDB listener. The test scripts guard against unsafe database selection, but no isolated DB was available. |
| Authentication workflows | **NOT VERIFIED** | Integration test source exercises registration, login, password reset, session invalidation, and logout, but the tests were not run in this environment. |
| Frontend lint | **PASS** | Current `npm run lint` passed. |
| Production build | **PASS** | Current `npm run build` passed. |
| Browser/responsive tests | **NOT VERIFIED** | No browser-based interaction was run. |
| Real email delivery | **NOT VERIFIED** | Requires SMTP configuration and sends real messages; intentionally not attempted. |

## 6. GitHub and Documentation — 10%

| Requirement | Status | Evidence |
|---|---|---|
| README / project description | **PASS** | README provides a clear ClassPulse description and problem statement. |
| Features / technologies / architecture | **PASS** | README and `ARCHITECTURE.md` describe roles, stack, request flow, models, and deployment. |
| Installation / run instructions | **PASS** | README includes prerequisites, install, environment setup, backend/frontend run, production build, demo seed, and test commands. |
| Documentation accuracy | **PARTIAL** | `DEPLOYMENT.md` says there is no root build script, but root `package.json` defines `"build"`. `API_DOCUMENTATION.md` says marks `/reports` is faculty/admin only, while `routes/marks.js` also permits students to see their own published marks. Update these claims. |
| Screenshots / demo | **PARTIAL** | Screenshot image files exist and README identifies them as earlier captures, not recaptured in the final pass. README correctly says there is no hosted demo or recording. |
| Code0 experience / 3–5 activities | **FAIL** | Honest disclosure is present, but no activities are complete. |
| Public GitHub readiness / publication | **NOT VERIFIED** | No `.git` metadata is present, so remote, tracked files, history, secret scans, commits, and publication cannot be confirmed. A GitHub submission checklist exists. |
| License | **PARTIAL** | README explicitly says no license is included. Add one if the submission/public repository requires it. |

## 7. Independent Understanding — 5%

**Your understanding cannot be assessed from source code alone: NOT VERIFIED.** Be prepared to explain:

1. How the React app bootstraps auth state and sends session-cookie API requests.
2. How `App.jsx`, `ProtectedRoute`, and `AppShell` select pages and navigation by role—and why server authorization is still required.
3. How Express middleware order, route factories, and `requireLogin` / `createRequireRole` protect endpoints.
4. How Mongoose models, validation, indexes, population, and aggregation support attendance, marks, fees, and assignments.
5. How passwords are hashed, sessions regenerated on login, and `authVersion` invalidates sessions after password reset.
6. Why event registration and payment verification need MongoDB transactions and a replica set.
7. How uploads are checked, stored in GridFS, linked to records, and authorized on download.
8. How errors are translated to safe responses, and what the tests do and do not prove.
9. Why Code0 work must be described separately from other AI assistance and independently verified.

## Prioritized findings and proposed fixes

These are recommendations only. No functional code changes were made; obtain approval and decide the policy questions before implementation.

### P1 — Cohort identity is not trusted or protected

`server.js` accepts `department`, `year`, `semester`, and `section` at public registration and includes all four in the self-service profile update allowlist (`server.js:518-520`). The Settings UI exposes those fields (`client/src/pages/SettingsPage.jsx:244-276`). These values are then used to scope student subjects, assignments, and announcements (`routes/portal.js`, `routes/assignments.js`, and `routes/announcements.js`). The registration UI's catalog dropdowns do not replace server-side enrollment authorization.

**Impact:** a student can choose or change cohort attributes that influence which cohort-specific data and assignment workflows the server returns. This is a source-level authorization/data-integrity finding; it was not runtime-reproduced because MongoDB was unavailable.

**Proposed fix:** make the cohort authoritative (for example, admin-managed enrollment/transfer), validate enrollment against an authoritative record on the server, and do not let an ordinary student change these fields directly. Add database-backed tests proving a student cannot change cohort or access another cohort's data. Decide whether self-selected cohorts are intended before implementation.

### P2 — Case-insensitive uniqueness can race

Registration and profile updates query email using a case-insensitive collation, but the `User` schema declares binary unique indexes for email and roll number (`server.js:123-126`). Such indexes can permit differently cased values to coexist if concurrent requests pass the pre-check. Normalize both identifiers consistently or use suitable collation indexes, and plan a duplicate check/migration before enforcing a new unique index.

### P2 — Account deletion leaves related records/files

`DELETE /api/delete-account` removes timetable/settings, selected club records, and the User (`server.js:693-724`), but does not remove or anonymize other related academic/financial records or uploaded GridFS files (for example marks, attendance, fees/payments, submissions, notifications, and files). This can leave dangling references and retain personal data.

**Proposed fix:** define retention/legal requirements first; then implement a tested transaction/cascade or deliberate anonymization strategy and report what is retained to the user. Do not blindly delete financial/audit records without a retention decision.

### P2 — Rate-limiter key count is not a hard cap

`middleware/rateLimiter.js:22-35` sweeps expired entries when the map reaches 10,000 keys, but still inserts another key if the sweep does not reduce the map below that size. The in-memory limiter can therefore grow beyond its stated bound under sufficiently many distinct keys.

**Proposed fix:** enforce a hard bound/eviction policy and consider a shared store if deploying multiple instances.

### P2 — State-changing GET logout / CSRF limitation

`server.js` exposes `GET /logout` that destroys a session. The project already documents that there are no CSRF tokens and that GET logout changes state (`KNOWN_LIMITATIONS.md`). Keep logout POST-only and review cookie/CSRF protections before production.

### P3 — Documentation / submission cleanup

- Correct the root-build statement in `DEPLOYMENT.md`.
- Correct marks report role scope in `API_DOCUMENTATION.md`.
- Re-run and date database-backed checks before replacing historical test evidence.
- Verify the actual repository root, ignored/tracked files, history for secrets, remote, license, and public status after initializing/opening the real Git repository.
- Re-capture screenshots or record a demo only after verifying the running app.

## Score estimate (not an evaluator score)

| Category | Weight | Audit estimate |
|---|---:|---:|
| Application Development | 25% | **18 / 25** |
| Code Quality | 20% | **15 / 20** |
| Problem Solving | 15% | **13 / 15** |
| Code0 AI Development Tool | 15% | **0 / 15** |
| Testing and Debugging | 10% | **5 / 10** |
| GitHub and Documentation | 10% | **6 / 10** |
| Independent Understanding | 5% | **3 / 5** |
| **Total estimate** | **100%** | **60 / 100** |

These are my evidence-based estimates from this audit, not actual evaluator marks. The original assignment handout was unavailable, and a database-backed run or assessment interview could change them.

## Manual tasks before submission

1. Decide and implement the cohort/enrollment policy; then run isolated MongoDB integration tests and role-scoped access tests.
2. Configure a dedicated replica-set `MONGODB_TEST_URI` (never production) and run `npm run test:db`; separately test registration/login and expected role access.
3. Verify desktop and mobile layouts and the main forms in a browser; check console/network failures.
4. Complete at least three authentic Code0 tasks with independent verification and real evidence.
5. Initialize or open the intended Git repository, inspect tracked files and history for secrets, add a license if required, and publish only after approval. No publication is claimed by this audit.
6. Configure SMTP only if testing real delivery is intended; use a controlled recipient and do not treat it as a pass until delivery is confirmed.

**Overall readiness: PARTIAL / NOT READY FOR FINAL SUBMISSION.** Core implementation and local static/unit checks are strong, but the cohort authorization design, missing Code0 activities, and unverified MongoDB-backed workflows must be resolved or explicitly accepted before submission.
