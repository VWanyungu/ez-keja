# khunt backend

Express 5 + TypeScript API on Bun, PostgreSQL through Knex, Better Auth plus first-party access and
refresh tokens. Source of truth for the schema is `Documentation/architecture/DATABASE_DESIGN.md`; the
engineering standards are in `.claude/skills/synergetic-standards/`.

Owner decisions that differ from the standards' defaults (Cloudinary in development and Cloudflare R2 in
production instead of SharePoint, e-mail-only notifications, release 2 built now, ...) are listed in the root
`CLAUDE.md`. What release 2 built, what is switched off and what is not verified:
`Documentation/release2-status.md`.

## Setup

```bash
cd backend
bun install
cp .envExample .env      # then fill it in; .env is gitignored, never commit it
bun run migrate          # creates the schema (needs a PostgreSQL user that owns the database)
bun run seed             # reference data (and, in development only, a dev Admin)
bun run seed:dev-catalogue  # development only: sample listers, areas and 8 published buildings, photos uploaded to Cloudinary (needs its credentials; every @khunt.local user has the password "password")
bun run dev              # http://localhost:3000, /health answers without the api-v header
```

All API routes except `/health` and Better Auth's `/api/auth/*` need the header `api-v: v1`.

## Accounts: who can register

Public `POST /auth/register` creates **hunters** (role `client`) only; sending `role` or `agentType` is a
`400 ROLE_NOT_ALLOWED`. Landlords, agents, caretakers and admins are onboarded by an admin through invites
(`admin_invites`, which now carry the account `role`: `landlord`, `agent`, `caretaker` or `admin`):

1. An admin (session or bearer token with the `admin` role) calls `POST /admin/invites` with
   `{ "email", "displayName", "role", "expiresInHours"? }` (default 72 h, max 168 h). The invitee gets an
   e-mail with a link to `FRONTEND_URL/accept-invite/<token>`; the response also returns the token, as a
   fallback if the mail fails. `GET /admin/invites` lists invites, `POST /admin/invites/:id/revoke` withdraws a
   pending one.
2. The invitee's page calls `GET /auth/admin-invites/:token` (e-mail, name, role, current privacy notice), then
   `POST /auth/admin-invites/accept` with `{ token, password, displayName?, phone?, language, privacyNoticeAccepted: true }`.
   That creates the account with the invited role, records consent, marks the invite used, and signs the
   person in (session cookie, access token, `khunt_refresh` cookie).
3. Landlord gets roles `client` + `landlord`; agent and caretaker get `client` + `agent` with agent type
   `agent` or `caretaker`; admin gets `admin`. Invites are single use, expire, can be revoked, store only a
   SHA-256 of the token, and every create, revoke and accept is in `audit_log`.

Accounts that already exist can still be given a role with `POST /admin/users/:id/roles`.

## Configuration

Every variable the code reads is in `.envExample` with a comment (a test fails if one is missing).

- **Development** is permissive: nothing is required except a database.
- **Staging and production** check the environment at boot (`v1/lib/validate-env.ts`, called from
  `index.ts` before anything connects). If something is missing the process exits with one line that
  lists the variable NAMES, never values:

  | | Staging | Production |
  |---|---|---|
  | Database | `STAGING_DB_HOST/PORT/USER/PASSWORD/NAME` | `PROD_DB_HOST/PORT/USER/PASSWORD/NAME` |
  | Auth secret | `BETTER_AUTH_SECRET` (or `AUTH_SECRET`) | same |
  | URLs | `CORS_ORIGIN`, `FRONTEND_URL`, `BETTER_AUTH_URL` | same |
  | Mail | `GMAIL_USER`, `GMAIL_APP_PASSWORD` | `USESENDY_API_KEY`, `MAIL_FROM` |
  | Files | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (while `STORAGE_DRIVER` is not `r2`) | `STORAGE_DRIVER=r2` and the `R2_*` and `CLOUDFLARE_*` names below; `CLOUDINARY_*` only if old Cloudinary rows exist |
  | Proxy and edge | `TRUST_PROXY=1` | `TRUST_PROXY=1`, `RATE_LIMIT_ENABLED` not `0`, https non-local URLs, no `SEED_DEV_*`, `INTEGRATION_SEND_MAIL` or `MAIL_TEST_ADDRESS` |
  | Payments | with `PAYMENTS_PROVIDER=daraja`: every `MPESA_*` name | `PAYMENTS_PROVIDER=daraja` is required while `PASS_REQUIRED` or `ASSISTED_SEARCH_ENABLED` is on; `fake` is refused |

  `GOOGLE_MAPS_API_KEY` stays optional: without it the commute endpoint answers "unavailable" and the
  rest of the site is unaffected. Get it from Google Cloud (Geocoding API and Directions API enabled,
  billing on, key restricted to the server's IP). `MAPS_DAILY_LIMIT` (default 1000) caps calls per day; the
  counter resets on restart, so in production also set it explicitly and add a Google Cloud budget alert
  (`bun run preflight` warns when it is unset). Cloudinary values come from the Cloudinary console
  (Dashboard, "API Keys").
- **CORS.** In staging and production `CORS_ORIGIN` must be an explicit comma-separated list with no `*`
  (credentials are on, so a reflected origin would let any site use a user's cookie). The app refuses to
  start otherwise. Development keeps "unset or `*` allows any origin".
- **Behind a reverse proxy.** Behind nginx (production: nginx with Cloudflare in front, see
  `deploy/SERVER_SETUP.md`) set `TRUST_PROXY=1` (hops to trust) so `req.ip` is the client's address and the
  rate limiter works per client. Production refuses to start without it. Leave it unset when the app is reached
  directly: a trusted `X-Forwarded-For` lets any client choose its own IP. `TRUST_PROXY=true` is refused.
  The proxy must set `X-Forwarded-For` and `X-Forwarded-Proto`.
- **Cookies.** The refresh cookie (`khunt_refresh`, httpOnly, `SameSite=Lax`, `Path=/auth`) gets `Secure`
  when `NODE_ENV=production`. Staging over HTTPS therefore sends it without `Secure` (an existing rule,
  tested in `refresh-cookie.test.ts`); change `lib/refresh-cookie.ts` if staging must be strict too.

### Release 2 environment variables

All are in `.envExample`, all optional in development, and every name is checked by `scripts/env-example.test.ts`.
Boot validation lists missing NAMES only (`v1/lib/validate-env.ts`, `validate-env-payments.ts`,
`validate-env-storage.ts`).

| Group | Names | Notes |
|---|---|---|
| Switches | `PASS_REQUIRED`, `ASSISTED_SEARCH_ENABLED` | `1` or `true` turns one on; unset is off. See "Feature flags" |
| Payments (M-Pesa Daraja) | `PAYMENTS_PROVIDER` (`fake` or `daraja`), `MPESA_ENV` (`sandbox` or `production`), `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_TRANSACTION_TYPE` (`CustomerPayBillOnline` or `CustomerBuyGoodsOnline`), `MPESA_PARTY_B` (optional till, defaults to the shortcode), `MPESA_CALLBACK_BASE_URL`, `MPESA_CALLBACK_SECRET` (32 or more characters, part of the callback path), `MPESA_CALLBACK_IP_ALLOWLIST` (optional, needs `TRUST_PROXY`), `MPESA_VERIFY_WITH_QUERY` (default on), `PAYMENT_PENDING_TTL_SECONDS` (default 600) | In staging and production `daraja` needs every name except `MPESA_PARTY_B`. Staging should use the Daraja sandbox |
| Storage | `STORAGE_DRIVER` (`cloudinary` or `r2`; unset means `cloudinary`), `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_PUBLIC`, `R2_BUCKET_PRIVATE`, `R2_PUBLIC_BASE_URL`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN` | Production needs `r2` and all of the `R2_*` and `CLOUDFLARE_*` names; the two buckets must differ and the public base URL must be an https custom domain, never `*.r2.dev`. `CLOUDFLARE_*` is for cache purge only |
| Video | `VIDEO_MAX_BYTES` (100 MB), `VIDEO_MAX_SECONDS` (120), `VIDEO_MAX_PER_BUILDING` (5), `FFMPEG_BIN`, `FFPROBE_BIN`, `STORAGE_SOFT_CAP_GB` (35) | `ffmpeg` and `ffprobe` must be on `PATH` where `process-videos` runs. New videos are refused 5 GB above the soft cap |
| Uploads | `MAX_UPLOAD_BYTES` (default 8 MB) | Also the limit of a visit photo |

The deploy scripts have their own variables (`KUMA_PUSH_BACKUP`, `BACKUP_RCLONE_REMOTE`,
`BACKUP_REMOTE_RETENTION_DAYS`, `WEB_RELEASES_DIR`, `WEB_CURRENT_LINK`, ...). They are documented in the headers of
`deploy/backup.sh` and `deploy/deploy.sh`, not in `.envExample`.

### Feature flags

| Flag | Default | What it does | Off means |
|---|---|---|---|
| `PASS_REQUIRED` | off | `lib/entitlement.ts` and `lib/viewer.ts` demand a House Hunter Pass for vacancy data, the contact block and phone, creating a viewing request and creating or resuming an alert, and search switches to its free mode for viewers without a pass | Everything is free and every response is as in release 1 (every user counts as having a pass) |
| `ASSISTED_SEARCH_ENABLED` | off | Lets the assisted-search routes work (`/assisted-searches*`, `/agent/assisted-*`, `/admin/assisted-*`) | Each of those routes answers 404 `FEATURE_DISABLED`. Earnings, visits and caretaker reports are **not** behind it |

Both are read on every call. Changing one needs a restart of the API process (`pm2 reload khunt-api --update-env`),
and the cron jobs read their own environment. Turning `PASS_REQUIRED` or `ASSISTED_SEARCH_ENABLED` on in
production needs `PAYMENTS_PROVIDER=daraja`, or the process refuses to start. Entitled without a pass:
Admin, agents of type `agent`, and the maintainers of a building on that building's pages.

### Payments provider

M-Pesa Daraja STK push, behind `modules/payments/provider.ts`. `PAYMENTS_PROVIDER=daraja` is the real provider.
`modules/payments/port.ts` is the contract other modules use (`registerPurpose`, `getPaymentsPort()`; tests
install a fake with `setPaymentsPort`). Money is whole KES. The callback is
`POST <MPESA_CALLBACK_BASE_URL>/payments/mpesa/callback/<MPESA_CALLBACK_SECRET>`, mounted in `app.ts` outside the
`api-v` check; a wrong secret is 404, a success is confirmed by an STK query unless `MPESA_VERIFY_WITH_QUERY=0`.
`jobs/settle-payments` settles charges whose callback was lost. Refunds and earnings payouts are **recorded**, not
sent: Admin pays by hand and enters the reference. The Daraja endpoints and result codes have not been checked
against Safaricom's own documentation (`Documentation/release2-status.md`); run the sandbox end to end before go-live.

### Storage drivers

`STORAGE_DRIVER` chooses where new files go: `cloudinary` (default, development and staging) or `r2`
(production). Each `files` row records its driver (`storage_driver`) and is read through that driver, so old
Cloudinary rows keep working after a switch. `v1/lib/storage/` holds the interface, the two drivers, the image
variants (on R2 every photo becomes three WebP sizes with all metadata removed, using `sharp`) and the fake used by
tests. Photos and evidence are uploaded through the API as the raw request body; video tours are uploaded with a presigned request (`presignUpload`) and then processed by `jobs/process-videos` on R2
(`ffmpeg`), while with Cloudinary the video is published at `complete` and Cloudinary transcodes on delivery. In production `getStorage()` refuses any driver other than `r2` for new uploads.

### What is fake in development and in tests

| Thing | Development | Tests |
|---|---|---|
| Payments | With `PAYMENTS_PROVIDER` unset or `fake`: a fake provider completes by itself after 5 s by the last four digits of the number (`...0000` cancelled, `...1111` insufficient funds, `...9999` never answers, else success). Nothing reaches Safaricom | The provider fake in `modules/payments/fake-provider.ts` (driven by the test), or `setPaymentsPort` with a stub; no test touches Safaricom |
| Files | Real Cloudinary when its keys are set (the default driver). R2 is never used unless you set `STORAGE_DRIVER=r2` and its names | `modules/files/fake-cloudinary.ts` and `lib/storage/fake.ts`; never real Cloudinary or R2 |
| Video processing | Cloudinary transcodes on delivery; `process-videos` finds nothing | `process-videos` takes the storage provider and an `exec` function by injection; no `ffmpeg` is run in CI |
| Mail | Real Gmail or Usesendy only if you set their keys | Keys blanked by `scripts/test-env.ts`; the injected fake sender |
| Maps | Real key if set, otherwise "unavailable" | Fake client |

## Scripts

| Command | What it does |
|---|---|
| `bun run dev` / `start` | API with watch / without |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run test` | Unit tests (`*.test.ts`), mail keys blanked |
| `bun run test:integration [words]` | Integration tests (`*.integration.ts`) on a throwaway database; optional comma-separated filter such as `search,files` |
| `bun run preflight` | Production readiness checks, run by `deploy/deploy.sh` before the API is reloaded (below) |
| `bun run migrate` | `migrate:latest` |
| `bun run migrate:rollback` | **Do not use on a shared database**, see Migrations |
| `bun run migrate:make name` | New migration |
| `bun run seed` | Seed files (reference data, settings rows, banner slots, the first assisted-search terms) |
| `bun run seed:dev-services` | Development only: sample nearby-service providers |

## Tests

- **Unit tests** need no database. **Integration tests** create `khunt_test_<timestamp>` on the server in
  `.env`, migrate and seed it, run the files listed in `scripts/run-integration-tests.ts` against it, and
  drop it. The user therefore needs `CREATEDB`. The release 1 files are listed in that script; **every other
  `*.integration.ts` under `v1/` is discovered and runs automatically** (alphabetically, after the release 1
  files), so a new area adds a file and edits no list. A file must clean up or namespace its own data and must not
  assume an empty table. Both runners use throwaway databases and never touch the shared development database.
- **The mail keys are blanked.** `bun run test` and `bun run test:integration` start the tests with
  `GMAIL_USER`, `GMAIL_APP_PASSWORD` and `USESENDY_API_KEY` set to empty (`scripts/test-env.ts`), because a
  real key in `.env` would otherwise make a test send real e-mail or hang on the network. Do not run a bare
  `bun test` when `.env` holds real keys: `scripts/test-env.test.ts` fails on purpose if it sees them.
  The rate limiter is off in tests too (`RATE_LIMIT_ENABLED=0`).
- **Testing real mail on purpose.** Set `INTEGRATION_SEND_MAIL=1` and send only to a valid, deliverable
  address from `v1/lib/mail-test-address.ts` (`MAIL_TEST_ADDRESS` or `mailTestAddress('tag')`). A made-up
  address bounces and gets the sending Gmail account flagged. Cloudinary, R2, Daraja, `ffmpeg` and the mail
  provider are never real in tests (see "What is fake in development and in tests").
- **Guards worth knowing.** `v1/db/schema-guards.integration.ts` (append-only and verification triggers are
  enabled, unindexed foreign keys are exactly the nine known partial-index-only ones),
  `v1/db/delete-policy.test.ts` (no new `DELETE`/`.del()` outside an allow-list, never on catalogue tables),
  `v1/db/migrations-roundtrip.integration.ts` (every `down` works, on its own throwaway database),
  `scripts/env-example.test.ts` (`.envExample` is complete).
- **CI** (`.github/workflows/ci.yml`) runs typecheck, unit and integration tests against a Postgres 16
  service container with no mail, storage or payment secrets, plus commitlint and a branch-name check on pull requests.
  `sharp` installs from prebuilt binaries under `bun install --frozen-lockfile`, so CI needs no extra step.
- **Release 2 tests worth knowing.** The `PASS_REQUIRED` modes (`off`, `free`, `pass`) are run in one process because
  the flag is read per call (`public-pages`, `search`, `engagement`, `search-phase-b`); `assertNoVacancyLeak` and a
  behavioural leak test check that a free viewer's responses do not change when vacancy counts do. The migration
  round trip covers the release 2 migrations; `schema-guards` holds the append-only list, including the money tables.

## Migrations

- Every migration has a working `down`; the round-trip test proves it.
- **NEVER run `bun run migrate:rollback` against a shared database** (dev, staging, production): it reverts
  a whole batch and once dropped `auth_refresh_tokens`. To undo one migration on a throwaway database:
  `bun run node_modules/knex/bin/cli.js migrate:down --knexfile knexfile.ts`, then `migrate:up` to check.
- Staging and production take `bun run migrate` with `NODE_ENV` set, before the new code starts.

## Jobs and schedule

Jobs are thin runners in `jobs/*.ts`, run by cron (never from request handlers) through `deploy/run-job.sh`.
Schedules are in `deploy/crontab.example` (Africa/Nairobi time). Each is idempotent and safe on two instances.

| Job | When | Safe to repeat because |
|---|---|---|
| `deliver-notifications` | every minute | rows claimed with `SKIP LOCKED` and a lease |
| `send-reminders` | daily 08:00 | unique `reminder_log` key, `SKIP LOCKED`, `ON CONFLICT DO NOTHING` |
| `expire-viewings` | daily 00:30 | one compare-and-swap update |
| `purge-files` | nightly 02:00 | Cloudinary "not found" is success; each step re-checks its row |
| `purge-expired-auth` | nightly 02:30 | deletes only rows already expired |
| `snapshot-metrics` | Monday 03:30 | unique weekly key plus an advisory lock |

Release 2 jobs. Times are Nairobi local time, as in `deploy/crontab.example`; every one is idempotent in the
database and run by `deploy/run-job.sh`.

| Job | When | What it does | Safe to repeat because |
|---|---|---|---|
| `settle-payments` | every minute | Asks Daraja about pending M-Pesa charges whose callback was lost, settles final answers and expires charges past `PAYMENT_PENDING_TTL_SECONDS` | compare-and-swap settlement, `SKIP LOCKED` batches |
| `remind-pass-expiry` | hourly at :05 | N-21 to pass holders whose pass ends within 24 hours | once per pass |
| `reconcile-payments` | daily 04:00 | Ledger invariants; Admins told once a day (N-24) | `notifyAdminsOnce` per day |
| `assisted-housekeeping` | hourly at :20 | Cancels unpaid searches after 2 hours, alerts Admins about unassigned and overdue ones. Installs the real payments port itself | one update per row; once-per-key notices |
| `accrue-building-earnings` | every 15 minutes | KES 100 to the agent who submitted an approved building | unique `(kind, source_id)` |
| `visit-reminders` | daily 08:15 | One combined N-41 per agent with visits due | `payload->>'dedupeKey'` |
| `viewing-maintenance` | every 15 minutes | 3-hour viewing reminders and the no-show sweep | `reminder_sent_at IS NULL RETURNING`; status compare-and-swap |
| `dispatch-vacancy-alerts` | every 5 minutes | Matches new vacancy signals to alerts and writes N-50 digests | `SKIP LOCKED`; signals marked processed in the same transaction |
| `expire-ads` | daily 00:10 | Ends expired campaigns, placements and providers; N-52 seven days ahead | status update; once per row and end date |
| `process-videos` | every minute, `nice -n 19` | Transcodes up to 5 uploaded videos per run (R2 only; needs `ffmpeg`) | one video at a time; final update is a compare-and-swap |
| `storage-usage` | daily 03:40 | Sums stored bytes per driver; N-70 to Admins at `STORAGE_SOFT_CAP_GB` | once per crossing |

`deploy/crontab.example` also runs `backup.sh` nightly at 01:00 and `pm2-healthcheck.sh` every 5 minutes.
The first lines of that file still call the release 2 jobs stubs; they are real now.

`deploy/run-job.sh` adds a per-host `flock` so runs of one job never overlap, and logs one line per run.

## Per-process state and PM2

Some state lives in the API process and is not shared:

- the commute caches and the daily Google Maps call counter with its N-11 threshold flags
  (`modules/commute`; the counter resets at 00:00 UTC),
- the rate limiter's counters (`v1/middlewares/rate-limit.ts`).

Each process also holds two connection pools: Knex (max 10) and Better Auth's own (max 10).

So `deploy/ecosystem.config.cjs` runs **one instance in fork mode**. With N instances the Maps budget and
every rate limit become "limit x N", counters reset on every restart, and the connections used are
`(10 + 10) x N`, which must stay below PostgreSQL `max_connections` (default 100) with room for migrations,
the cron jobs and monitoring (design 10.3). To scale out first move those states to a shared store
(Redis or a Postgres table); the rate limiter is a single middleware, so that is a contained change.
Bun does not run under PM2 cluster mode, so "more instances" means separate processes behind the proxy.

**Reloading.** On SIGTERM/SIGINT `index.ts` stops accepting connections, lets in-flight requests finish
(`SHUTDOWN_TIMEOUT_MS`, default 10 s; PM2 `kill_timeout` is 15 s), closes both pools and exits. In fork mode
`pm2 reload` is a stop then start, so accepted requests complete but new connections are refused for the
second or two the process takes to boot. That is not zero-downtime.

## Rate limiting

In-process fixed window per client IP and route group, answering `429` with `Retry-After` and the usual
envelope. On in staging and production, off elsewhere (`RATE_LIMIT_ENABLED=1|0` overrides). Defaults
(assumptions, tune from real traffic): strict 20 per 15 min (login, register, forgot/reset password, refresh,
admin-invite lookup and accept), moderate 60 per minute (contact events, commute, uploads), generous 300 per
minute (search, public building / space-type / lister pages). Variables: `RATE_LIMIT_<STRICT|MODERATE|GENEROUS>_MAX`
and `_WINDOW_SECONDS`. The route table is `v1/rate-limit-routes.ts`. Better Auth's own `/api/auth/*` routes use
Better Auth's limiter, not this one.

## Backups

`deploy/backup.sh` runs a daily `pg_dump` in custom format, pipes it into `gpg` when `GPG_RECIPIENT` is set
(so no plaintext copy touches the disk), checks the file, and then prunes backups older than
`BACKUP_RETENTION_DAYS` (default 14). Credentials never go on the command line: set `PGHOST`, `PGUSER`,
`PGDATABASE` and `PGPASSFILE` (a `chmod 600` `.pgpass`) in the cron environment or in a file named by
`BACKUP_ENV_FILE`.

**Off-host copy.** Set `BACKUP_RCLONE_REMOTE` (an `rclone` remote on a third R2 bucket, `azkeja-backups`, a different
provider from the VPS); the file is copied there after it is written and copies older than
`BACKUP_REMOTE_RETENTION_DAYS` (default 30) are deleted. `KUMA_PUSH_BACKUP` is an Uptime Kuma push URL the script pings on
success and failure.

**Not done, needs the owner (NFR-BKP-01, `deploy/LAUNCH_CHECKLIST.md`):** a **restore test before launch** (below),
repeated now and then. The script's rclone path was syntax-checked only.

**Restore procedure** (onto a new, empty database; never over a live one):

```bash
gpg --decrypt khunt-20260101T010000Z.dump.gpg > khunt.dump      # skip for an unencrypted dump
createdb khunt_restore
pg_restore --no-owner --dbname khunt_restore khunt.dump
psql -d khunt_restore -c "select count(*) from profiles"          # spot-check real data
```

Then point a copy of the app at `khunt_restore` (or rename databases during a real recovery) and run the
smoke checks. Keep the private key somewhere other than the server that holds the backups.

## Deploying

Production runs on a Contabo VPS (Ubuntu LTS) behind nginx and Cloudflare. Development keeps what it has. The runbook
is `deploy/SERVER_SETUP.md` (machine hardening, PostgreSQL on localhost, the app, nginx and the Cloudflare ranges, R2
buckets, cron, backups, monitoring, GitHub deploys); the go-live list is `deploy/LAUNCH_CHECKLIST.md`.

- **`.github/workflows/deploy.yml`** runs after CI is green for a commit on `main`, in the GitHub Environment
  `production` (required reviewers), one at a time, never cancelled. It builds the frontend, copies it to a release
  directory, and runs `deploy/deploy.sh <sha>` over SSH. Secrets (`SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_KEY`,
  `SSH_KNOWN_HOSTS`) and variables (`VITE_API_URL`, `VITE_FRONTEND_URL`) live in that environment.
- **`deploy/deploy.sh <sha>`** records the running sha, checks out the new one, installs locked dependencies, takes a
  pre-migration backup, runs `NODE_ENV=production bun run migrate`, runs `bun run preflight`, reloads PM2, waits for
  `/health`, then flips the web root. If anything after the checkout fails it checks out the previous sha and reloads.
  Migrations are never rolled back: write them expand-then-contract.
- **Production preflight** (`bun run preflight`, `scripts/preflight.ts`): checks the environment (names), `ffmpeg` and
  `ffprobe` on `PATH`, the database connection, a put, head and delete of a throwaway object in **both** R2 buckets
  (which also proves the Cloudflare purge token), and that nginx overwrites `X-Forwarded-For` with the client address
  taken from `CF-Connecting-IP`. It also prints the warnings of `findEnvWarnings` (Maps key or daily limit unset). Exit
  code 1 on any failure, so a deploy stops before the API is touched.
- `deploy/nginx/azkeja.conf.example`, `deploy/nginx/update-cloudflare-ips.sh`, `deploy/logrotate.khunt.example` and
  `deploy/ecosystem.config.cjs` (one fork instance, `max_memory_restart` 768M because `sharp` resizes in-process).

The workflow, `deploy.sh`, nginx config and runbook were syntax-checked only; none has run against a real server.

## Monitoring

`GET /health` (no `api-v` header) returns 200 with the database check, or 503; `?check=live` skips the
database. Uptime Kuma (off the VPS) watches it, the site, `media.<domain>`, certificate expiry, and the backup push; `deploy/pm2-healthcheck.sh` uses the `live` form so a database outage
never restarts the API. There is **no `/metrics` endpoint**: Prometheus would need one exposing request
counts and latencies, the two connection pools' sizes, the rate limiter's rejections and the Maps counter,
in the Prometheus text format, plus a scrape job and Grafana dashboards. Not built.
