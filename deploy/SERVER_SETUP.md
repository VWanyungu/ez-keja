# Production server runbook (Contabo VPS, Ubuntu LTS)

Release 2 design 04, section 3. Production follows the BRD: Contabo Cloud VPS, Cloudflare (DNS, CDN, R2), Usesendy
for mail, M-Pesa Daraja for payments. Development and staging keep Cloudinary, Gmail and a local or hosted database.
The domain is **not decided yet**: everywhere below `<domain>` means the production domain, `api.<domain>` the API and
`media.<domain>` the public file bucket. Replace them when it is bought; nothing in the repository holds a real one.

Do this once, in order. Then deploys are automatic (`.github/workflows/deploy.yml` runs `deploy/deploy.sh <sha>`).
After it, walk through `deploy/LAUNCH_CHECKLIST.md`.

## 1. The machine

```bash
timedatectl set-timezone Africa/Nairobi        # crontab.example times are Nairobi local time
adduser --disabled-password khunt              # the app user; never run the app or cron as root
usermod -aG sudo <your-admin-user>             # your own named admin account, used for setup
# key-only SSH, no root login: in /etc/ssh/sshd_config set PermitRootLogin no and PasswordAuthentication no
systemctl reload ssh
apt update && apt install -y ufw fail2ban unattended-upgrades nginx ffmpeg rclone curl unzip gnupg postgresql-16
dpkg-reconfigure -plow unattended-upgrades
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
ufw default deny incoming && ufw allow OpenSSH      # 443 is opened to Cloudflare only, step 4
```

If `postgresql-16` is not in the default Ubuntu repository for the chosen release, add the PostgreSQL project's apt repository first.

Bun and PM2 for the app user:

```bash
sudo -iu khunt
curl -fsSL https://bun.sh/install | bash -s "bun-v1.4.2"     # the version CI uses
bun add -g pm2 && pm2 install pm2-logrotate
```

## 2. PostgreSQL (localhost only)

`postgresql.conf`: `listen_addresses = 'localhost'`, `max_connections = 100` (the API uses 20, cron jobs a few).

```sql
CREATE ROLE khunt LOGIN PASSWORD '<generated>';          -- put the password in backend/.env and .pgpass only
CREATE DATABASE khunt OWNER khunt;
```

Optionally split owner and runtime roles as in DATABASE_DESIGN 10.3. The `.env` below uses `PROD_DB_*` with host `127.0.0.1`.

## 3. The application

```bash
sudo -iu khunt
git clone <repo-url> ~/khunt && cd ~/khunt
cp backend/.envExample backend/.env && chmod 600 backend/.env      # then fill it in, see below
mkdir -p ~/logs /var/www/azkeja/releases   # the second may need sudo mkdir + chown khunt
cd backend && bun install --frozen-lockfile
NODE_ENV=production bun run migrate && NODE_ENV=production bun run seed    # the dev admin seed skips itself in production
NODE_ENV=production bun run preflight        # must pass before the first start
pm2 start ~/khunt/deploy/ecosystem.config.cjs --env production
pm2 save && pm2 startup systemd              # prints one command; run it as root so the API returns after a reboot
```

`backend/.env` for production (names only, values from the owner; the app refuses to start and lists the names it misses):

| Group | Names |
|---|---|
| Runtime | `NODE_ENV=production`, `PORT=3000`, `TRUST_PROXY=1` (required), `RATE_LIMIT_ENABLED` unset (on) |
| Database | `PROD_DB_HOST=127.0.0.1`, `PROD_DB_PORT`, `PROD_DB_USER`, `PROD_DB_PASSWORD`, `PROD_DB_NAME` |
| Auth and URLs | `BETTER_AUTH_SECRET` (32+ random characters), `BETTER_AUTH_URL=https://api.<domain>`, `FRONTEND_URL=https://<domain>`, `CORS_ORIGIN=https://<domain>,https://www.<domain>` |
| Mail | `USESENDY_API_KEY`, `MAIL_FROM` |
| Files | `STORAGE_DRIVER=r2`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_PUBLIC`, `R2_BUCKET_PRIVATE`, `R2_PUBLIC_BASE_URL=https://media.<domain>`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN` |
| Video | `VIDEO_*` defaults are fine; `FFMPEG_BIN`/`FFPROBE_BIN` only if not on PATH; `STORAGE_SOFT_CAP_GB` (35) |
| Maps | `GOOGLE_MAPS_API_KEY` restricted to this server's IP, and `MAPS_DAILY_LIMIT` explicit (about 300 a day stays near the free tier) plus a Google Cloud budget alert, because the in-process counter resets on restart |
| Payments | `PAYMENTS_PROVIDER=daraja` and the `MPESA_*` names, only when `PASS_REQUIRED` or `ASSISTED_SEARCH_ENABLED` is turned on |

Never set `SEED_DEV_*`, `INTEGRATION_SEND_MAIL` or `MAIL_TEST_ADDRESS` in production: the boot check refuses them.
Production does not need `CLOUDINARY_*` (the files start empty on R2); keep them only if old Cloudinary files must stay readable.

## 4. nginx, TLS and Cloudflare

1. Cloudflare dashboard: add the zone, SSL/TLS mode **Full (strict)**, create an **Origin Certificate** for `<domain>` and `*.<domain>`, save as `/etc/ssl/cloudflare/<domain>.pem` and `.key` (key `chmod 600`).
2. DNS (proxied, orange cloud): `<domain>`, `www` and `api` pointing at the VPS. `media` is added in step 5 as an R2 custom domain, not an A record.
3. `sudo cp deploy/nginx/azkeja.conf.example /etc/nginx/sites-available/azkeja.conf`, replace the `<domain>` placeholders, symlink into `sites-enabled`, remove the default site.
4. `sudo deploy/nginx/update-cloudflare-ips.sh` writes `/etc/nginx/cloudflare-realip.conf` (the real-IP ranges). Then open 443 to Cloudflare only: `ufw allow from <range> to any port 443 proto tcp` for each printed range. Add the script to a monthly root cron. Finally `nginx -t && systemctl reload nginx`.
5. **Why this matters:** the API trusts one proxy hop (`TRUST_PROXY=1`). nginx adopts the visitor from `CF-Connecting-IP` only for Cloudflare addresses and overwrites `X-Forwarded-For` with it. If either is wrong, the rate limiter sees Cloudflare's address (all visitors share one limit) or a client-chosen address (no limit). `bun run preflight` checks the config text; the launch checklist checks it live.

## 5. Cloudflare R2 (files)

Create three buckets: `azkeja-public`, `azkeja-private`, `azkeja-backups` (names are yours; put them in `.env`). Then:

- **Custom domain** on the public bucket: `media.<domain>` (never the `r2.dev` address; the boot check refuses it).
- **Public bucket CORS:** none needed for images and video playback. **Private bucket CORS:** allow `PUT` and `HEAD` from `https://<domain>` with header `Content-Type`, because browsers upload video tours straight to a presigned URL.
- **Lifecycle rule** on the private bucket: delete objects under `khunt/production/uploads/` after 1 day (abandoned or oversize raw uploads; a presigned PUT cannot cap the size, so the API checks it at `complete`).
- **API tokens:** an R2 token scoped to the three buckets (object read and write) for `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` (the backups bucket may use its own token in rclone only); a second token with only Zone, Cache Purge for `CLOUDFLARE_API_TOKEN`.
- **Cache Rule** for `media.<domain>`: eligible for cache, Edge TTL 1 month, respect origin for browsers. Objects are immutable (UUID keys, `Cache-Control: public, max-age=31536000, immutable`); Range requests work for video.

## 6. Cron, backups and monitoring

```bash
crontab -u khunt deploy/crontab.example        # edit KHUNT_DIR and KHUNT_LOG_DIR first (/home/khunt/khunt, /home/khunt/logs)
sudo cp deploy/logrotate.khunt.example /etc/logrotate.d/khunt
```

- **Backups.** Make `~/backup.env` (`chmod 600`) with `PGHOST=127.0.0.1`, `PGUSER`, `PGDATABASE`, `PGPASSFILE=$HOME/.pgpass`, `GPG_RECIPIENT`, `BACKUP_RCLONE_REMOTE=r2backups:azkeja-backups/khunt` and `KUMA_PUSH_BACKUP=<push url>`. Run `rclone config` as `khunt` to create the `r2backups` remote (S3, provider Cloudflare, the backups bucket's token). Keep the **private** GPG key off this server. Run `deploy/backup.sh` once by hand and watch it copy; the nightly cron line runs it with `BACKUP_ENV_FILE=/home/khunt/backup.env`. Remote copies older than 30 days are deleted.
- **Restore test (required before launch):** the procedure is in `backend/README.md` "Backups"; do it onto a scratch database from the **remote** copy, not the local file.
- **Uptime Kuma** (the existing Synergetic instance, off this VPS) monitors `https://api.<domain>/health`, `https://<domain>`, a `HEAD` on a `media.<domain>` object, the certificate expiry, and the push heartbeats of backup and `deliver-notifications`; alerts go to Discord or Teams. Add `KUMA_PUSH_*` pings to other jobs the same way as backup.sh if wanted. Prometheus and Grafana need a `/metrics` endpoint that does not exist; they stay out of scope and must not run on this VPS.
- `deploy/pm2-healthcheck.sh` is already in the crontab (restarts the API if PM2 or `/health?check=live` says it is down).

## 7. Deploys from GitHub

1. Create an SSH key pair **only for deploys**; put the public key in `/home/khunt/.ssh/authorized_keys`.
2. GitHub: Settings, Environments, **production**, add **required reviewers**; add secrets `SSH_HOST`, `SSH_PORT`, `SSH_USER` (`khunt`), `SSH_KEY` (the private key) and `SSH_KNOWN_HOSTS` (output of `ssh-keyscan -p <port> <host>`, verified by fingerprint against the server console) and variables `VITE_API_URL`, `VITE_FRONTEND_URL`.
3. A push to `main` runs CI; when it is green the Deploy workflow waits for the reviewer, builds the frontend, copies it to `releases/<sha>`, and runs `deploy/deploy.sh <sha>`: backup, migrate, preflight, reload, wait for `/health`, then point `/var/www/azkeja/current` at the new build. On a failure the previous commit is checked out and the API reloaded; migrations are never rolled back, so write them expand-then-contract.
4. Manual rollback: `ssh khunt@<host> 'cd ~/khunt && deploy/deploy.sh <older sha>'` (the frontend build for that sha must still be in `releases/`; the last five are kept).
