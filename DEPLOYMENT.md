# classPulse production deployment

This guide prepares classPulse for Render or Railway. It does not deploy the
application or change any cloud settings.

## Runtime and commands

Both package manifests require Node.js `>=22.12.0`. The client uses Vite 8,
which requires Node.js `^20.19.0 || >=22.12.0`; Mongoose 9 requires Node.js
`>=20.19.0`. Use Node.js 22.12 or newer for a consistent supported runtime.

The root `package.json` provides `start` (`node server.js`) and `dev`
(`nodemon server.js`). The client provides `build`, `lint`, `dev`, and
`preview`. There is no root `build` script: build the client explicitly:

```sh
npm ci --include=dev
npm ci --prefix client --include=dev
npm run build --prefix client
```

Start the production service with:

```sh
npm start
```

The platform must run the service continuously: the reminder scheduler runs
inside the Express process. The service listens on the platform-provided
`PORT` and exposes `/api/health`.

## Render

Create a **Web Service** from the repository. Set the Root Directory to the
folder containing the root `package.json` and `server.js` (for this project,
`classroom-notifier-main` if the connected repository is its parent).

- **Runtime:** Node
- **Build Command:** `npm ci --include=dev && npm ci --prefix client --include=dev && npm run build --prefix client`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Environment:** add the variables listed below.
- Use an always-on service plan; a service that sleeps will not run reminders
  while stopped.

Render terminates HTTPS at its proxy. Keep the public service URL HTTPS and
ensure proxy headers are preserved so Express can issue secure session cookies.

## Railway

Create a project/service from the repository and set its Root Directory to the
folder containing the root `package.json` and `server.js`.

- **Build Command:** `npm ci --include=dev && npm ci --prefix client --include=dev && npm run build --prefix client`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health` (if enabled for the service)
- **Environment:** add the variables listed below.
- Keep the service running continuously so the in-process reminder scheduler
  can execute.

Use the platform-provided HTTPS domain or attach a custom HTTPS domain before
setting `FRONTEND_URL`.

## Production environment variables

Set these in the provider's secret/environment settings, not in source control:

| Name | Required | Value to configure |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `MONGODB_URI` | Yes | TLS-enabled MongoDB connection string for the production database |
| `SESSION_SECRET` | Yes | A randomly generated secret with at least 32 characters; keep stable across instances |
| `FRONTEND_URL` | Yes | The public HTTPS origin where classPulse is served, without a subpath |
| `EMAIL_USER` | Yes | Gmail sender account |
| `EMAIL_PASS` | Yes | Gmail App Password, not the account password |
| `MAX_UPLOAD_BYTES` | No | Upload limit from 1 KiB to 50 MiB; defaults to 10 MiB |
| `PORT` | Platform-provided | Do not hard-code; Express reads the provider-assigned port |
| `TZ` | Recommended | Campus IANA timezone, identical on every instance (for example, `Asia/Kolkata`) |

`MONGODB_TEST_URI` is for isolated integration tests only. `VITE_API_PROXY_TARGET`
is for local Vite development only; neither is needed in production. Never put
secrets in `VITE_*` variables, since Vite variables may be included in the
browser bundle.

The server validates the five required production variables, checks that
`SESSION_SECRET` is at least 32 characters, and rejects a non-HTTPS
`FRONTEND_URL`. `.env.example` contains placeholders for local development;
replace them in the provider settings rather than copying development values
into production.

## MongoDB production setup

1. Use MongoDB Atlas or another TLS-enabled replica-set deployment. Configure a
   dedicated production database (the current local default is
   `classroom_notifier`).
2. Create a database user limited to the classPulse database with the
   permissions needed to read/write collections and create indexes. Startup
   creates the reminder-delivery TTL index.
3. Configure Atlas Network Access for the provider's outbound IPs or use
   private networking where available. Avoid broad public access; if a provider
   has changing egress IPs, choose an appropriate private/static-egress
   option.
4. Put the complete TLS connection string in `MONGODB_URI`. URL-encode special
   characters in the database username/password. Keep the URI out of logs and
   source control.
5. Use the same `MONGODB_URI` and `SESSION_SECRET` on every application
   instance. MongoDB-backed sessions and reminder claims rely on shared state.

## SMTP setup

The current mailer is configured for Gmail SMTP with STARTTLS on port 587.
Enable 2-Step Verification on the sender account and create a Gmail App
Password. Set that value as `EMAIL_PASS`; do not use the normal account
password. Confirm that the provider permits outbound SMTP on port 587 and
verify delivery to a controlled mailbox before launch.

Password-reset links use `FRONTEND_URL`; reminders and reset messages use the
same SMTP credentials. Published club events also use this mailer and process
student recipients asynchronously in bounded batches. If the mail credentials
are absent in a non-production environment, queued event notices remain
pending until the credentials are configured. The app does not require a
separate SMTP URL variable.

## Frontend, API, and HTTPS routing

Production is a single-origin deployment: Vite builds the React app into
`client/dist`, and Express serves that build and the API. Vite's `/api` proxy is development-only; do not deploy a separate
static frontend or set `VITE_API_PROXY_TARGET` for the production app.

The platform should provide HTTPS and forward the original protocol header.
Express trusts one reverse proxy in production, and the session cookie is
`HttpOnly`, `SameSite=Lax`, and `Secure`. Set `FRONTEND_URL` to the exact public
HTTPS origin; reset links will be incorrect if it points to localhost or a
different host. The server serves `/api/health` for provider health checks.

Reminder claims are atomic in MongoDB, so multiple instances sharing the same
database avoid sending the same event twice. All instances must use the same
campus timezone. Delivery is at-most-once: a process crash after claiming an
event but before SMTP accepts it can result in a missed reminder.

## Backups

Use Atlas automated backups/snapshots (and point-in-time recovery when
available on the chosen tier) as the primary production backup. Set retention
and recovery objectives appropriate for the data. Test restoration to a
separate database/cluster before relying on a backup.

For an additional manual archive, install MongoDB Database Tools and use
PowerShell. Set `MONGODB_URI` in the local process environment without pasting
it into source files or logs:

```powershell
$backupDirectory = 'D:\classPulseBackups'
New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
$backupFile = Join-Path $backupDirectory ("classPulse-{0}.archive.gz" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
mongodump --uri="$env:MONGODB_URI" --archive="$backupFile" --gzip
Get-FileHash -Path $backupFile -Algorithm SHA256
```

Store the archive in an access-controlled, encrypted location separate from
the application checkout. It contains account data and password hashes.
Protect it like production data and periodically verify that an archive can be
read.

## Recovery

1. Declare maintenance and take a fresh snapshot of the current production
   database before starting recovery.
2. Restore the snapshot/archive to a **separate recovery database or cluster**.
   Do not restore over the live database as the first step, and do not use
   `mongorestore --drop` without an approved recovery plan.
3. Validate the recovered users, timetables, and settings. Preserve the
   `reminder_deliveries` collection to avoid re-sending already claimed
   reminders. Do not restore the `sessions` collection. If the selected
   snapshot restore includes it, rotate `SESSION_SECRET` before bringing the
   recovered service online so old session cookies cannot be reused.
4. Test the recovered database with a temporary service configuration and
   confirm `/api/health`, authentication, and representative timetable and
   settings reads.
5. After approval, set production `MONGODB_URI` to the validated recovery
   database and restart the service. Keep the previous database and backup
   untouched until the recovered service has been verified.

Never run a restore against production until the target URI and recovery
procedure have been checked. No backup or restore is performed by this guide.
