# Known limitations

Honest list of what ClassPulse does not (yet) do, or does only partially.

## Deployment and data
- **MongoDB must be a replica set.** Event registration and payment verification use transactions. On a standalone `mongod` those routes answer `503`. MongoDB Atlas is a replica set already.
- **No payment gateway.** Fees are recorded and verified manually; nothing collects money.
- **Email is Gmail SMTP only**, configured by one sender account. Class reminders are claimed at-most-once (a crash between claim and send can skip a reminder); ambiguous SMTP outcomes for club announcements are deliberately not retried to avoid duplicates.
- **Pagination is partial.** Several list endpoints cap results (for example 1,000 roster rows, 2,000 submissions) instead of paging.
- **Attendance statuses** are `present`, `absent`, `excused` (no `late`).
- **No student lifecycle tools** (archive/deactivate/graduate) and no audit log of administrative actions.

## Security
- **Rate limiter is in memory.** Counters reset on restart and are not shared across multiple instances. Use a shared store (for example Redis) if you scale out.
- **No Content-Security-Policy.** The legacy inline-script pages are gone, so a CSP is now possible, but it was not added because it could not be verified in a real browser in this pass.
- **No CSRF tokens.** Protection relies on `SameSite=Lax` cookies and JSON-only write endpoints. `GET /logout` changes state.
- **No two-factor authentication**, no account lockout beyond rate limiting, 30-day session lifetime.
- **Uploads** are validated by extension and file signature and size, but are not virus-scanned.
- **Case-insensitive uniqueness is enforced in application code**, not by a database collation index; accounts created before this change may still have mixed-case emails (they can still sign in).

- **Club archiving is a soft delete** (`active=false`); it is refused while upcoming events exist, but past events and their registrations are kept.
- **Frontend role guard is cosmetic.** `ProtectedRoute` role checks only hide pages; authorization is enforced by the Express routes.

## Code and testing
- `server.js` (~1,100 lines) still holds the authentication, timetable and scheduled-job logic; extracting them into routers would help maintainability.
- **No React component or automated browser tests** in the repository. An older standalone Selenium kit from earlier versions was intentionally dropped.
- `npm run test:reminders` needs real Gmail credentials and sends real email, so it is not part of the standard checks.
- Verified on Linux with Node.js 22.24 and MongoDB 8.0.40 only; Windows/macOS, MongoDB Atlas and deployed environments were not exercised. No real browser was available when the final package was tested.
