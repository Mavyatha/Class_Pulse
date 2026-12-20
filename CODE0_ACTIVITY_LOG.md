# Code0 activity log

> **Integrity notice.** The assignment requires the **Frigga Code0 VS Code extension** and asks for 3–5 development activities in which *you* used it. This file is a **plan plus evidence template**. **No Code0 activity has been performed or recorded yet.** Do not mark anything as completed until you have actually done it in Code0, verified the result yourself, and captured evidence. Other AI tools (Claude, Copilot) must be described as what they are, never as Code0.

Install: https://marketplace.visualstudio.com/items?itemName=frigga.code0

## Status

| # | Task | Status | Evidence captured |
|---|---|---|---|
| 1 | Understand the architecture | ☐ not performed | – |
| 2 | Review/improve a React component | ☐ not performed | – |
| 3 | Create/improve an Express API | ☐ not performed | – |
| 4 | Review MongoDB integration | ☐ not performed | – |
| 5 | Debug/test a workflow | ☐ not performed | – |

The brief needs **3–5**; completing all five gives margin if one is not useful. Record the real outcome even if Code0's suggestion was wrong or you rejected it, since honest verification is part of what is evaluated.

---

## Task 1 – Understand the existing architecture
- **Description:** Have Code0 explain how a request travels from the React app to MongoDB and how roles are enforced.
- **Suggested prompt:** *"Explain this project's architecture. Starting from `client/src/services/api.js`, trace what happens when a student registers for a club event: which Express route handles it, which middleware runs, which Mongoose models and transaction are used, and how the role is checked."*
- **Files:** `client/src/services/api.js`, `client/src/pages/ClubEventsPage.jsx`, `server.js`, `routes/clubs.js`, `auth/authorization.js`, `models/portal.js`
- **Verify yourself:** open each file Code0 names and confirm the route path, the `requireStudent` guard, the capacity check and `withTransaction` really exist; check ARCHITECTURE.md agrees; draw the flow from memory.
- **Expected outcome:** an accurate request-flow explanation you can repeat unaided.
- **Evidence to capture:** screenshot of the prompt and answer; your own corrections to anything wrong; a note of what you confirmed in the code.

## Task 2 – Review and improve a React component
- **Description:** Ask Code0 to review `AnnouncementsPage.jsx` for loading, empty, error and accessibility handling, and to add client-side search by title.
- **Suggested prompt:** *"Review `client/src/pages/AnnouncementsPage.jsx`. List issues with loading/empty/error states, accessibility and responsiveness. Then add a search box that filters announcements by title, keeping the existing Tailwind cream/black styles and the shared `Input` component."*
- **Files:** `client/src/pages/AnnouncementsPage.jsx`, `client/src/components/Input.jsx`, `client/src/components/MessageBox.jsx`
- **Verify yourself:** run `npm run lint` and `npm run build`; try the page at desktop and 390 px width; test with zero results and with an API error (stop the backend); confirm no new dependency was added; read the diff line by line.
- **Expected outcome:** a small, reviewed diff that passes lint/build and behaves correctly in the browser.
- **Evidence:** prompt/response screenshots, `git diff`, lint/build output, before/after screenshots.

## Task 3 – Create or improve an Express API
- **Description:** Add validated pagination to `GET /api/portal/announcements`.
- **Suggested prompt:** *"In `routes/announcements.js`, add optional `limit` (1–100, default 50) and `page` (≥ 1) query parameters to the announcements list. Validate them, return 400 for invalid values, keep the existing audience filtering, and keep the response shape backward compatible. Follow the validation style used elsewhere in this file."*
- **Files:** `routes/announcements.js`, `tests/unit/announcements.test.js`, `API_DOCUMENTATION.md`
- **Verify yourself:** confirm the audience filter is untouched (a student must not see other departments' notices); call the endpoint with `limit=0`, `limit=1000`, `page=abc`; add or run tests (`npm test`); update the API docs.
- **Expected outcome:** a backward-compatible, validated change with tests.
- **Evidence:** prompt, diff, test output, curl/Postman results for valid and invalid inputs.

## Task 4 – Review MongoDB integration
- **Description:** Have Code0 review schemas and indexes for query performance and data integrity, particularly case-insensitive uniqueness of `User.email` and `User.rollNumber`.
- **Suggested prompt:** *"Review the Mongoose schemas in `models/portal.js` and the `userSchema` in `server.js`. Identify missing or redundant indexes against the queries in `routes/`, and any integrity gaps. Specifically, explain how to enforce case-insensitive unique email and roll number at the database level without breaking existing data. Do not change code yet; propose changes and risks."*
- **Files:** `models/portal.js`, `server.js` (user schema, login/register queries), `routes/*.js`
- **Verify yourself:** for each suggested index, find the query it would serve; run `explain()` against a **local test or demo database** (never production); check that a proposed unique index would not fail on existing duplicates; decide what to implement.
- **Expected outcome:** a reasoned list of improvements, with at least one you can justify or reject using evidence.
- **Evidence:** prompt/response, your `explain()` output, a short written decision.

## Task 5 – Debug or test an application workflow
- **Description:** Add an integration test for assignment resubmission rules and diagnose any failure.
- **Suggested prompt:** *"Using the setup in `tests/integration/role-workflows.test.js`, add a test that creates an assignment with `allowResubmission: false`, submits once (200/201), submits again (expect 409), then repeats with `allowResubmission: true` and expects the second upload to succeed and `version` to increase. Use only the isolated test database."*
- **Files:** `tests/integration/role-workflows.test.js`, `routes/assignments.js`, `package.json`
- **Verify yourself:** run `npm run test:workflows` against your **own** `MONGODB_TEST_URI` (replica set); temporarily break the route to confirm the test fails; confirm cleanup leaves no test documents.
- **Expected outcome:** a passing test that fails when the rule is broken.
- **Evidence:** prompt, test code, passing and deliberately-failing runs.

---

## Evidence template (copy per completed task)

```
Task #:            Date:
Prompt used:
What Code0 produced / suggested:
How it helped (and where it was wrong or unhelpful):
What I independently verified (commands, files, results):
Final outcome (commit/diff reference):
Screenshots: <file names in docs/code0/>
```
Keep screenshots in `docs/code0/` and link them from the README once real.

## Changes made with Claude (not Code0)

For transparency, these edits were made by Claude (Anthropic) during the audit/hardening pass. Understand each before submitting — you may be asked to explain them.

| Area | Files |
|---|---|
| Rate limiting on login/register/reset | `middleware/rateLimiter.js`, `server.js`, `tests/unit/securityMiddleware.test.js` |
| Security headers, hide `X-Powered-By` | `middleware/securityHeaders.js`, `server.js` |
| `/test-email` admin-only in production | `server.js` |
| Case-insensitive account lookup, lower-case emails | `server.js` |
| 503 for missing transaction support | `services/transactions.js`, `routes/clubs.js`, `routes/fees.js` |
| Deprecated Mongoose option | `routes/*.js`, `services/clubEventEmailNotifications.js`, `tests/unit/announcements.test.js` |
| Integration test runner fix + scripts | `package.json` |
| New role-workflow integration tests | `tests/integration/role-workflows.test.js` |
| Seed script clean exit | `scripts/seed-demo.js` |
| Fees nav link by role | `client/src/components/AppShell.jsx` |
| Club archive restriction (409 with upcoming events) | `routes/clubs.js`, `tests/integration/club-api.test.js` |
| Role-aware route guard for `/fees` and `/management` | `client/src/components/ProtectedRoute.jsx`, `client/src/App.jsx` |
| Repo hygiene | `.gitignore`, `.gitattributes`, `.env.example`; removed `test-email.js`, `tests/diag-mongo.js` |
| Documentation and screenshots | `README.md`, `API_DOCUMENTATION.md`, `ARCHITECTURE.md`, `TESTING_REPORT.md`, `KNOWN_LIMITATIONS.md`, `docs/` |
| Final consolidation (2026-12-20) | Removed legacy `public/` pages and `/design-preview` (`server.js`, `client/src/App.jsx`, `client/vite.config.js`), login redirect value, test and documentation updates |
