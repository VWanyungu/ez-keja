# Release 2 status

Written 2026-12-17 on branch `feature/release2-docs`. Nothing here is deployed. Details: `Documentation/architecture/release2/`,
`Documentation/architecture/DATABASE_DESIGN.md` §5.8, SRS v0.3.2 §6.12 to §6.22, `backend/README.md`.

## What is built

All of it is code with tests (unit and integration, fake providers only):

- Payments by M-Pesa Daraja STK push, with callback, status query, sweeper job, recorded refunds and daily reconciliation.
- House Hunter Pass (KES 200, 14 days) and the gate that depends on it.
- Assisted search (KES 1,500 and the agent, candidate, viewing, outcome and refund flow).
- Earnings and payouts (recorded only), weekly building visits, caretaker vacancy reports.
- Viewing sessions and the shared queue, vacancy alerts, building reviews.
- Featured placements, banners and the advertising admin.
- Video tours (R2 with `ffmpeg`; Cloudinary in development), the storage drivers, and the production deploy kit
  (`deploy/`: runbook, nginx, `deploy.sh`, backup, preflight, workflow).

## What is off by default, and how to switch it on

Both switches are read on every call. Set them in `backend/.env` and restart the API (`pm2 reload khunt-api --update-env`).

| Feature | Switch | Before you turn it on |
|---|---|---|
| House Hunter Pass gate | `PASS_REQUIRED=1` | `PAYMENTS_PROVIDER=daraja` and every `MPESA_*` name (production refuses to start otherwise). Run the Daraja sandbox end to end. Check the free search mode on the site. Tell users. |
| Assisted search | `ASSISTED_SEARCH_ENABLED=1` | Legal advice on the Estate Agents Act (Cap. 533), see below. `PAYMENTS_PROVIDER=daraja`. At least one agent set up in `/admin/assisted-agents`. The first terms (version `2026-12`) are seeded; review them. |

Everything else (earnings, visits, caretaker reports, queue, alerts, reviews, banners, video) is live with no switch.
Production also needs `STORAGE_DRIVER=r2`, the `R2_*` and `CLOUDFLARE_*` names, and the cron lines in `deploy/crontab.example`.
The go-live list is `deploy/LAUNCH_CHECKLIST.md`.

## Not verified

- **Daraja.** The STK Query path and response shape, the OAuth path, the production host, `ResultCode 1` as insufficient funds,
  code `4999` treated as still processing, and the Nairobi-time timestamp were written from the design and not checked
  against Safaricom's documentation or the sandbox.
- **R2.** A presigned upload cannot cap the size; it is bounded by the 10-minute ticket, a check at `complete`, and a bucket
  lifecycle rule on `uploads/` that must be set by hand. `UNSIGNED-PAYLOAD`, presigned signatures and the Cloudflare cache-purge
  call were tested against stubs only.
- **Cloudinary video** upload, Admin API and delivery URL: tested against fakes only.
- **`ffmpeg`.** Never run for real. Its arguments and the `ffprobe` parser are unit tested only. `process-videos` has no
  memory cap of its own.
- **Deploy kit.** The workflow, `deploy.sh`, `backup.sh` (including rclone), nginx config and runbook were syntax-checked,
  not run on a server. `bun run preflight` has not run against real R2 buckets.
- **Kiswahili strings** for release 2 e-mails and pages are unreviewed.
- `POST /visits/photos` has no automated test.
- **Not built:** an admin screen for payments and passes (API only), a purge job for the 7-year ledger retention (recorded only),
  a `/metrics` endpoint.

## Open owner questions

1. **Production domain and host names** (app, `api.`, `media.`). The refresh cookie needs one registrable domain.
2. **Estate Agents Act advice** before `ASSISTED_SEARCH_ENABLED` is turned on.
3. **Who counts as "landlord agrees to priority"** for the queue (BRD BR6): today an agent or Admin records it after consent given outside the system.
4. **BRD BR9** (landlords cannot edit data; only Azkeja agents do) is untouched.
5. Daraja **paybill or till** (`MPESA_TRANSACTION_TYPE`), and who owns the go-live.
6. **Ledger retention** period (7 years proposed).

These are OQ-54 to OQ-59 in the SRS.
