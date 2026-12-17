# Production launch checklist

Release 2 design 04, section 4. Tick each line with the date and who did it. `<domain>` is a placeholder until the
domain is bought (the BRD excludes it).

## 1. Accounts and DNS
- [ ] Domain bought; Cloudflare zone active; SSL mode Full (strict); Origin Certificate installed
- [ ] R2 buckets `public`, `private`, `backups` created; custom domain `media.<domain>` on the public one
- [ ] Private bucket CORS allows `PUT`/`HEAD` from `https://<domain>`; lifecycle expires `uploads/` after 1 day
- [ ] R2 token scoped to the buckets; separate cache-purge token (Zone, Cache Purge only); Cache Rule on `media.<domain>`
- [ ] Usesendy domain verified (SPF, DKIM, DMARC records in Cloudflare)

## 2. Server (`deploy/SERVER_SETUP.md`)
- [ ] Timezone Africa/Nairobi, `ufw` (443 open to Cloudflare ranges only), key-only SSH, fail2ban, unattended upgrades, 2 GB swap
- [ ] Bun, PM2 (`pm2 startup` and `pm2 save` done), PostgreSQL 16 on localhost, nginx, ffmpeg, rclone installed
- [ ] User `khunt`; repo checked out; `backend/.env` is `chmod 600`; `.pgpass`; GPG public key imported (private half stored elsewhere)
- [ ] Crontab installed from `deploy/crontab.example`; logrotate installed

## 3. Application
- [ ] `NODE_ENV=production bun run migrate` and `bun run seed` ran (no dev admin was created)
- [ ] The first real Admin was created out of band (not through a seed)
- [ ] `bun run preflight` is green: env, ffmpeg and ffprobe, database, a put/head/delete in both buckets, nginx forwards the real client IP
- [ ] `PASS_REQUIRED` and `ASSISTED_SEARCH_ENABLED` are off at launch (and `PAYMENTS_PROVIDER` is `daraja` before either is turned on)
- [ ] The Admin invited the agents (admin-only onboarding)

## 4. Smoke test on the real stack
- [ ] Upload a photo: the response has three `https://media.<domain>/...webp` URLs; fetching one twice shows `CF-Cache-Status: HIT` and `Cache-Control: public, max-age=31536000, immutable`
- [ ] Upload a 60 s phone video end to end (create, PUT to the ticket, complete, `processing`, `ready`); it plays with seeking (Range) and shows its poster and filmed date
- [ ] An over-long video and an over-size file are rejected with a reason; a renamed non-video file gets 415
- [ ] Erase a photo (admin removal, then the nightly purge-files, or run it by hand): the URL answers 404 after the purge, not from the edge cache
- [ ] `req.ip` is the visitor, not Cloudflare and not 127.0.0.1: hammer one login 25 times from one machine and get 429 there, while another network is unaffected
- [ ] The refresh cookie has `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/auth`
- [ ] CORS rejects a foreign origin (`curl -H 'Origin: https://example.org' ...` gets no `Access-Control-Allow-Origin`)
- [ ] A Usesendy mail arrives (register a test hunter; the verification or notification mail is delivered, not in spam)

## 5. Operations
- [ ] Uptime Kuma monitors and the Discord or Teams alert work: stop PM2, get the alert, start it
- [ ] The health-check cron fires (see `logs/healthcheck.log`); `deliver-notifications` heartbeat is green
- [ ] A backup ran, was copied to the backups bucket, and a **restore from that remote copy** onto a scratch database was verified
- [ ] A deploy ran from GitHub (with the reviewer approval), and a **deliberate failed deploy** rolled back to the previous commit

## 6. Limits and cost
- [ ] Google Maps key restricted to the server IP, `MAPS_DAILY_LIMIT` set, Google Cloud budget alert set
- [ ] The storage soft-cap mail (N-70) was tested once by setting `STORAGE_SOFT_CAP_GB=0` for one `storage-usage` run on staging
- [ ] Stored files are under the R2 free tier (10 GB) or the overage is accepted (about USD 0.015 per GB a month)

## 7. Legal
- [ ] Privacy notice is live; ODPC registration decided; the landlord permission form for filming is in use (video upload requires the consent box)
