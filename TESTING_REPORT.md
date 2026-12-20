# Testing report

Every result in the "Executed" tables was produced by running the command shown on **2026-12-20**, on Linux with Node.js 22.24, a **local MongoDB 8.0.40 single-node replica set bound to 127.0.0.1**, and `npm ci` installs of the final folder. Nothing is reported as passed unless it was run.

## Executed in the final consolidation pass

| # | Command / check | Result |
|---|---|---|
| 1 | `npm test` (unit + auth) | **15 suites, 49 tests – all passed** |
| 2 | `npm run test:integration` (real MongoDB) | 1 suite, 1 test – passed |
| 3 | `npm run test:clubs` (real MongoDB) | 1 suite, 1 test – passed (includes the 409 club-archive rule) |
| 4 | `npm run test:workflows` (real MongoDB) | 1 suite, 14 tests – passed |
| 5 | `npm run lint` (client, Oxlint) | 0 warnings, 0 errors |
| 6 | `npm run build` (client, Vite) | succeeded |
| 7 | `npm audit` (backend prod deps and client) | 0 vulnerabilities |
| 8 | `npm run seed:demo` then `npm run reset:demo` | seeded 33 users, 3 departments, 12 subjects, 36 assignments, 50 fees, 5 clubs, 15 events; reset removed only the seeded run |

Total automated tests executed: **65** (49 unit + 16 database-backed).

### Live run of the real server (HTTP, real MongoDB)
The production-style server (`node server.js`, serving the built React app) was started and exercised with `curl`:

| Check | Result |
|---|---|
| `GET /api/health` | 200, `database: connected` |
| `GET /` and `GET /dashboard` | 200, React `index.html` (client-side routing fallback) |
| `GET /api/profile` without a session | 401 |
| `GET /api/nope` | 404 JSON error |
| Register with a weak password | 400 with the password-policy message |
| Login with a JSON operator object (`{"$ne": ""}`) | 400 (NoSQL operator injection rejected) |
| Register a valid student | 201; stored document has a bcrypt-hashed password, lower-cased email, role `student` |
| Register the same account again | 409 |
| Login with a wrong password | 401 `Invalid credentials` |
| Login by email in different letter case | 200 with a session cookie |
| `GET /api/profile` with the session | 200 |
| `GET /api/portal/users` as a student | 403 |
| `GET /api/portal/attendance/summary` as a student | 200 |
| `POST` then `GET /api/timetable` | 200, data persisted in MongoDB |
| `GET /logout`, then `GET /api/profile` | 302, then 401 |
| Response headers | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` present; `X-Powered-By` absent |
| Backend terminal | no errors or unhandled exceptions logged |

## What the automated tests cover

- **Unit (49):** error-handler mapping without leakage, authorization helper, session invalidation, attendance / marks / assignment / fee / file / announcement logic, club event rules and email batching, due-notification logic, demo-database guards, rate limiter and security headers.
- **Integration – `production-api`:** register → login → profile / timetable / settings → password-reset session invalidation → cleanup; anonymous access rejected on protected routes; unknown API route returns 404.
- **Integration – `club-api`:** coordinator, admin and student access boundaries; club creation, membership, event publication, registration, duplicate and capacity conflicts, cancellation, and refusal to archive a club that still has upcoming events.
- **Integration – `role-workflows` (14):** anonymous 401s; non-admins blocked from admin APIs; case-insensitive login and duplicate-email rejection; login throttling (429 + `Retry-After`); security headers; HttpOnly / SameSite session cookie; admin academic structure; faculty roster, attendance, marks, assignment lifecycle and announcements; fee creation, payment, admin verification using MongoDB transactions.

## Fixed in this consolidation pass

1. **Removed the legacy standalone HTML UI** (`public/`, the `*.html` routes, and their proxy entries). The React app already covers every page, and the duplicate UI was the main architecture complaint. The related integration assertions were updated.
2. **Removed the dev-only `/design-preview` page** (a UI-kit demo with placeholder content that was publicly routable) and its unused imports.
3. **Login response `redirect`** pointed at the removed `/dashboard.html`; it now returns `/dashboard`.
4. Documentation corrected to match the above, and stale "not run" claims replaced by the results above.

## Fixed in earlier passes (carried forward, re-confirmed by the passing suites)

Integration tests needed `--experimental-vm-modules`; event registration on a standalone MongoDB now returns a clear 503; account lookup is case-insensitive with lower-cased emails; deprecated Mongoose `new: true` replaced; the seed script exits cleanly; the Fees link is shown only to roles that can use it; club archiving restriction; role-aware frontend route guards.

## Not verified

- **No real browser was available in the final pass.** Page rendering, console output, form interaction and responsive layout were **not** re-checked in a browser. The screenshots in `docs/screenshots/` and any earlier Selenium or mutation-check results come from earlier sessions and were not reproduced here.
- `npm run test:reminders` and real SMTP delivery (needs Gmail credentials and sends real email).
- MongoDB Atlas, Render deployment, HTTPS-only cookie behaviour in production, load and performance.
- Windows and macOS; Node versions other than 22.
- No React component-level tests exist in the repository.
