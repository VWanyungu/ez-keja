# Release 2 design 04: storage abstraction, video tours, production setup

Status: design, 2026-12-17. **Reconciled with designs 01 to 03: `00-reconciliation.md` wins wherever it differs from this file** (the shared `v1/index.ts`, rate-limit, runner, `.envExample` names and crontab edits are done by the foundation; `validate-env-storage.ts` is yours; `photoUrls` moved to `lib/photo-urls.ts`). Assumes the owner decisions of 2026-12-17 are implemented elsewhere. **Prod follows the BRD, dev keeps what exists.** BRD figures: Contabo Cloud VPS 4 (about USD 6.17, KES 800), R2 (10 GB free, then USD 0.015/GB), hosting plus storage "about KES 900", 40 GB for under KES 100.

## 1. Storage abstraction

### 1.1 Decisions

| Decision | Rationale |
|---|---|
| `StorageProvider` interface in `backend/v1/lib/storage/`, drivers `cloudinary` (dev, staging) and `r2` (prod), chosen by `STORAGE_DRIVER` (unset = `cloudinary`, so dev is unchanged). | Only two production call sites build URLs (`public-catalogue.ts:77`, `files/service.ts toPhotoItem`); the rest already goes through `getCloudinary()`. |
| The existing `CloudinaryClient` stays; a 40-line adapter makes it a `StorageProvider`. `setCloudinaryClient`/`getCloudinary` stay as shims over the registry. | `search-fixtures`, `verification.integration`, `data-requests.integration` and both dev seeds keep working untouched, so other agents' files are not edited. |
| **R2 images: variants generated at upload with `sharp`**, not Cloudflare Images. | Pre-generated WebP costs USD 0. Cloudflare Images/Resizing needs a paid plan or a metered allowance (verify current pricing); Images at USD 5/month is KES 650, which blows the KES 900 hosting+storage line. R2 egress is free, the CDN serves the variants, so bandwidth costs nothing. |
| Per-row `storage_driver`; reads resolve the provider **by row**, new uploads use `STORAGE_DRIVER`. | Existing Cloudinary rows keep working; no big-bang copy. |
| Two R2 buckets: `public` (custom domain `media.<domain>`, never `r2.dev`) and `private` (evidence, raw video uploads, no public access, presigned GET). | Mirrors `delivery_type` `upload`/`authenticated`; `ck_files_visibility_delivery` keeps its meaning. |
| S3 signing with `aws4fetch` (about 3 KB, no dependencies), not the AWS SDK. | Same hand-rolled `fetchFn`-injection style as `lib/cloudinary.ts`, so tests stub `fetch`. New dependencies `sharp` and `aws4fetch` need owner approval (standards rule 1). |

### 1.2 Interface (sketch; exact types in `lib/storage/types.ts`)

```ts
type Kind = 'photo' | 'evidence' | 'video' | 'video-source';
interface ObjectRef { driver; key: string; kind: Kind; visibility: 'public'|'restricted' }
interface StoredObject extends ObjectRef { mimeType; format; bytes; width: number|null; height: number|null }
interface StorageProvider {
  readonly driver: 'cloudinary' | 'r2';
  readonly videoMode: 'managed' | 'self';        // Cloudinary transcodes on delivery; R2 needs our job
  keyPrefix(): string;                           // khunt/<NODE_ENV>, same as assetFolder() today
  put(i: { key; kind; visibility; body: Buffer | { filePath }; mimeType; filename }): Promise<StoredObject>;
  delete(ref): Promise<void>;                    // idempotent, all variants, then CDN purge (r2)
  imageUrls(ref): { thumb; medium; full };       // replaces publicUrl(id, width)
  mediaUrl(ref): string;                         // video file, poster variants
  signedDownloadUrl(ref, ttlSeconds): string;
  presignUpload(i: { key; mimeType; maxBytes; ttlSeconds }): Promise<UploadTicket>; // {method, url, headers?, fields?, expiresAt}
  head(ref): Promise<{ bytes; mimeType; durationSeconds?; width?; height? } | null>;
  readRange(ref, from, to): Promise<Buffer>;     // magic bytes after a direct upload
  download(ref, destPath): Promise<void>;        // for the video job
}
```
`getStorage(driver?)` is the registry; `setStorageProvider(fake|null)` is the test seam. In production `getStorage()` throws unless the resolved new-upload driver is `r2` (defence in depth behind the boot check).

### 1.3 Keys, variants, headers

- Keys use the existing prefix: `khunt/<env>/photos/<fileId>/{thumb,medium,full}.webp`, `khunt/<env>/evidence/<fileId>[.pdf]`, `khunt/<env>/videos/<videoId>/{video.mp4,poster-thumb.webp,poster-medium.webp,poster-full.webp}`, `khunt/<env>/uploads/<videoId>/source` (private). Keys are UUIDv7 based and never reused, so objects are immutable.
- `put(kind:'photo')` on R2: `sharp(buf, {limitInputPixels: 40e6}).rotate()` (EXIF orientation applied, then all metadata dropped, including GPS), resize `withoutEnlargement` to long edge 320 / 800 / 1600, WebP q70/76/80. Concurrency capped at 2 (one process, so `max_memory_restart` 512M goes to 768M). The original is **not** kept (EXIF and storage). Evidence is stored as uploaded, no variants.
- Size: about 335 KB per photo, so 4,500 photos is about 1.5 GB. Only video can threaten the goal: 40 GB costs `(40 - 10) x 0.015 = USD 0.45 = KES 58`.
- Headers on every public PUT: `Cache-Control: public, max-age=31536000, immutable`, correct `Content-Type`. Private: `private, no-store`. Cloudflare Cache Rule on `media.<domain>`: cache everything, edge TTL 1 month; Range requests work for video.
- Cloudinary keeps `q_auto,f_auto` URLs (`imageUrls` returns today's three URLs).

### 1.4 Delete and erasure

`delete(ref)` removes every variant key (`DeleteObject` answers 204 for a missing key, so it is idempotent like Cloudinary "not found") and then calls the Cloudflare cache purge API for those URLs. Without the purge an erased photo stays served for up to a year from the edge. If the purge fails, `delete` throws, `purge-files` counts a failure and does not set `purged_at`, and the next night retries. `purge.ts` changes only to resolve the provider per row (`f.storage_driver`) and pass the full ref. Video removal sets `purge_requested_at` immediately (not the 30-day photo window) to stop paying for storage.

### 1.5 `files` migration and existing rows

`20261219180060_files_storage_driver.ts`:
- add `storage_driver text NOT NULL` with `ck IN ('cloudinary','r2')`; backfill `'cloudinary'`, then drop any default;
- **keep the column name `public_id`** and redefine it as "driver key" (Cloudinary public id, or the R2 key for single-object files and the folder key for image sets). A rename would touch purge, erasure, tests and DATABASE_DESIGN for no behaviour gain;
- widen `ck_files_resource_type` (+`video`), `ck_files_format` (+`webp`,`mp4`), `ck_files_mime` (+`image/webp`,`video/mp4`,`video/quicktime`);
- `insertFile` stops deriving format and size from the upload and takes `mimeType`, `format`, `bytes`, `width`, `height` from `StoredObject` (an R2 photo row says `image/webp`, size of the `full` variant);
- `down`: re-adds the old checks and raises if any non-Cloudinary or video rows exist (the round-trip test runs on an empty database).

Production starts empty, so no copy is needed. If the owner wants staging content in prod, `scripts/copy-files-to-r2.ts` (optional) downloads each Cloudinary row, runs `put`, then updates `storage_driver` and `public_id`.

### 1.6 Tests

`lib/storage/fake.ts` (in-memory, records puts/deletes/purges) serves every suite; `createFakeCloudinary` stays. A shared `storageContract(makeProvider)` runs on the fake and on `r2` with a stubbed `fetch` (Cache-Control and Content-Type set, delete idempotent on 404, presign shape, failed cache purge makes `delete` throw). `images.test.ts` runs real sharp on a tiny JPEG with GPS EXIF: three WebP outputs, widths capped, no EXIF, pixel bomb rejected. Nothing touches real R2 or Cloudinary.

## 2. Video tours (BR10)

### 2.1 Decisions

| Topic | Decision |
|---|---|
| Who uploads | Role `agent` or `admin` with maintainer access, or staff, on the building (`loadBuildingAccess`). Landlords and caretakers view only (BR9). |
| Pass gating | None: free for guests, like photos (BRD lists video outside the pass). Public endpoint needs no login. |
| Upload path | **Presigned direct-to-storage, not through the API.** `express.raw` buffers the whole body in a single 512 MB-capped process and `MAX_UPLOAD_BYTES` is 8 MB. R2: presigned `PUT` (10 minutes). Cloudinary (dev): signed form `POST` to `video/upload`. `presignUpload` hides the difference; the client follows `{method,url,headers|fields}`. Photos and evidence keep the raw-body path. |
| Content types | `video/mp4`, `video/quicktime` (iPhone). Limits (env, defaults): `VIDEO_MAX_BYTES` 100 MB, `VIDEO_MAX_SECONDS` 120, `VIDEO_MAX_PER_BUILDING` 5 (any mix of building and unit tours). |
| Validation | At `complete`: `head` size <= limit, `readRange(0,32)` must show an `ftyp` box with an allowed brand (the magic-byte check), else delete the object and return 415. Then the job runs `ffprobe` (duration, streams, codec) as the real check. Over limits: object deleted, video `failed` with a reason. A presigned PUT can overshoot until `complete`; bounded by the 10-minute ticket and a bucket lifecycle rule expiring `uploads/` after 1 day. |
| Processing | `jobs/process-videos.ts` (cron every minute, `flock`, `nice -n 19`, one video at a time): download source, `ffmpeg` to 720p H.264 CRF 28, AAC 96k, `-movflags +faststart`, `-map_metadata -1` (no geotag, per decision), poster frame at 1 s plus sharp variants, upload to the public bucket, set `ready`, request purge of the source. About 1.2 Mbit/s, so 90 s is about 14 MB: 200 tours is about 3 GB. Dev (`managed`): no job; Cloudinary transcodes on delivery (`vc_h264,h_720,c_limit`, poster `so_1`); `complete` reads duration and bytes from the Admin API and goes straight to `ready`. |
| Moderation | Uploaders are the 3 trusted agents and admin, so no approval queue. Controls: mandatory `consent_confirmed` (landlord permits filming, no identifiable people, BRD data protection), `recorded_at` shown to hunters ("Filmed 12 Dec", read from ffprobe creation time), admin takedown with reason and audit entry (`video.add`, `video.remove`), and the existing hunter `reports` flow on the building. |
| Cost control | Hard per-building cap; 720p re-encode; `storage-usage` job (daily) sums `files.size_bytes` per driver and e-mails the Admins with notification **N-70** at `STORAGE_SOFT_CAP_GB` (default 35; template in `templates-storage.ts`); above 40 GB new video uploads answer 503 `STORAGE_BUDGET`. Removed videos purge next night. R2 egress is free. |
| Playback | Progressive MP4 with faststart and Range requests from `media.<domain>`. No HLS or Cloudflare Stream (billed per minute stored and viewed; clips are 2 minutes). `<video controls playsInline preload="metadata" poster=...>`; `preload="none"` when `navigator.connection.saveData`. |

### 2.2 Data model: new `videos` table (not extending `photos`)

`photos` carries cover/category constraints and a composite foreign key to public files; videos have a lifecycle. Migration `20261219180061_videos.ts`:

`videos(id uuid pk, building_id fk not null, space_type_id fk null, title text null (<=80), status text ck IN ('uploading','processing','ready','failed','removed'), fail_reason text, source_key text, source_file_id fk files null (restricted; created at complete), file_id fk files null (public mp4), poster_file_id fk files null, duration_seconds smallint, width_px, height_px, recorded_at timestamptz, sort_order smallint, consent_confirmed_at timestamptz not null, uploaded_by fk auth_users, removed_at, removed_by, removed_reason, created_at, updated_at)`. Indexes: `(building_id, status)` plus an index on every FK (`schema-guards`). `space_type_id` must belong to `building_id` (service rule). Raw upload rows reuse the `files` orphan and `purge_requested_at` machinery in `purge-files`.

### 2.3 API (module `modules/videos`)

| Route | Who | Result |
|---|---|---|
| `GET /buildings/:id/video-tours` | public | ready videos: id, title, unitId, durationSeconds, recordedAt, `poster{thumb,medium,full}`, `url` |
| `GET /buildings/:id/videos` | agent/admin | all statuses with `failReason` |
| `POST /buildings/:id/videos` `{filename, contentType, sizeBytes, title?, spaceTypeId?, consent:true}` | agent/admin | 201 `{video, upload: UploadTicket}`; checks cap, limits, building not withdrawn |
| `POST /videos/:id/complete` | uploader/admin | 202, status `processing` (or `ready` in dev) |
| `PATCH /videos/:id` `{title?, sortOrder?}`, `DELETE /videos/:id` `{reason}` | agent/admin | audit entry |

Public pages embed `videosForBuildings(conn, ids)` from `lib/public-videos.ts` (a one-line call added by the owner of `public-pages/service.ts` after merge).

### 2.4 Frontend surfaces (no visual design)

- **Hunter, building and unit pages:** "Video tours" section, hidden when empty. Card: poster, duration, title, filmed date. Player states: poster idle, loading, playing, error (message, retry, direct link). Unit page lists that unit's tours first, then the building's. Strings in English and Kiswahili.
- **Agent, `/lister/buildings/:id/videos`** (`ProtectedRoute`, agent/admin): list with status chips (uploading, processing with 5 s polling, ready, failed with reason, removed). "Add video" form: file picker (`video/mp4,video/quicktime`), title, optional unit, consent checkbox. Client pre-checks size and duration from `<video>` metadata. States: idle, validating, uploading (XHR progress, cancel), finalising, processing, ready, failed (retry), cap reached, storage budget reached. Writes use `useMutation`. The byte upload itself goes straight to the ticket URL, an exception to "all HTTP through `api()`" because that client targets our API only; note it in a code comment.
- **Admin:** remove with a required reason from the same list. Search-card badge: cut.

## 3. Prod vs dev configuration

### 3.1 Env matrix (names only)

| Concern | Dev | Staging | Production |
|---|---|---|---|
| `NODE_ENV` | `development` | `staging` | `production` |
| Database | `DB_*`, local Postgres | `STAGING_DB_*` | `PROD_DB_*`, Postgres 16 on the VPS, `127.0.0.1` |
| Files | `STORAGE_DRIVER` unset (cloudinary), `CLOUDINARY_*` optional | `cloudinary`, `CLOUDINARY_*` required | **`r2` only**: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_PUBLIC`, `R2_BUCKET_PRIVATE`, `R2_PUBLIC_BASE_URL`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN` (cache purge only). `CLOUDINARY_*` optional (legacy rows) |
| Mail | none (blanked in tests) | `GMAIL_USER`, `GMAIL_APP_PASSWORD` | `USESENDY_API_KEY`, `MAIL_FROM` |
| Maps | `GOOGLE_MAPS_API_KEY` optional | optional | key restricted to the VPS IP; `MAPS_DAILY_LIMIT` explicit (default 300 per day, about the 10,000 free loads a month) plus a Google Cloud budget and quota cap, because the in-process counter resets on restart |
| Video | `VIDEO_*` defaults | same | same; `ffmpeg`/`ffprobe` on PATH (`FFMPEG_BIN`, `FFPROBE_BIN` optional) |
| URLs, CORS | permissive | explicit list | explicit list, all `https`, none `localhost`/`127.*`/`*.local` |
| `TRUST_PROXY` | unset | `1` | **`1` required** |
| Rate limit | off | on | on (`RATE_LIMIT_ENABLED=0` refused) |
| Seeds | dev admin and catalogue opt-ins | off | `SEED_DEV_*` refused |
| Monitoring (cron scripts) | none | optional | `KUMA_PUSH_*` URLs |

### 3.2 Boot validation (`lib/validate-env.ts`, owner WP-E)

Extend `findEnvProblems` (names only, as today): production requires `STORAGE_DRIVER=r2`, the R2 and Cloudflare names, `TRUST_PROXY`, https URLs, distinct bucket names, an `R2_PUBLIC_BASE_URL` that is not `*.r2.dev`; it refuses `RATE_LIMIT_ENABLED=0`, `SEED_DEV_*`, `INTEGRATION_SEND_MAIL`, `MAIL_TEST_ADDRESS`. It stops requiring `CLOUDINARY_*` in production. Staging or dev with `STORAGE_DRIVER=r2` requires the R2 names. New `findEnvWarnings` (logged, not fatal): Maps key or limit unset in prod. `scripts/preflight.ts` (run by `deploy.sh` before reload) does the active checks: `ffmpeg`, `ffprobe`, DB connect, R2 put/head/delete of a throwaway key in both buckets, nginx `X-Forwarded-For` sanity. `.envExample` gets every new name (a test enforces it).

### 3.3 Contabo VPS versus what `deploy/` assumes

| Today (HostPinnacle/DirectAdmin) | Production on Contabo |
|---|---|
| DirectAdmin provides web server, TLS, DB access; README says "DirectAdmin/nginx" | We own all of it: Ubuntu LTS, `ufw`, key-only SSH, fail2ban, unattended upgrades, 2 GB swap, `timedatectl set-timezone Africa/Nairobi` (`crontab.example` times are Nairobi local) |
| Hosted DB | Postgres 16 on the VPS, localhost only, `max_connections` 100 (the API uses 20). Optional: the `khunt_owner`/`khunt_app` split of DATABASE_DESIGN 10.3 |
| Proxy and TLS by the panel | **nginx** plus a Cloudflare Origin Certificate, SSL mode Full (strict), 443 open to Cloudflare ranges only. `real_ip_header CF-Connecting-IP` with the Cloudflare ranges, then `proxy_set_header X-Forwarded-For $remote_addr` (overwrite), so `TRUST_PROXY=1` yields the real client. `client_max_body_size 10m`; SPA `try_files`; immutable cache on `/assets`; CSP allowing `media.<domain>` (img/media) and the R2 S3 host (connect) |
| `ecosystem.config.cjs` | Unchanged: one fork instance. Only `max_memory_restart` 512M to 768M (sharp). Add `pm2 startup systemd` and `pm2 save`; `pm2-logrotate` |
| No deploy job | New `deploy.yml` (below) |
| Backups to local disk, off-host copy undone | `backup.sh` plus `rclone` to a third **R2 bucket** `azkeja-backups` (different provider from the VPS), 30 days kept; backup.sh pings Uptime Kuma push URL; restore test before launch |
| No video | `apt install ffmpeg`; cron: `process-videos` every minute, `storage-usage` daily; `crontab.example` and `run-job.sh` get `nice` for the first |
| Monitoring undone | Uptime Kuma (off-VPS) monitors `https://api.<domain>/health`, the site, `media.<domain>` HEAD, cert expiry, and push heartbeats from backup and `deliver-notifications`; alerts to Discord or Teams. Prometheus and Grafana need a `/metrics` endpoint that does not exist; defer, and keep them off the VPS (RAM) |
| DNS | Cloudflare: `<domain>`/`www` and `api` proxied to the VPS, `media` bound to the public R2 bucket, SPF/DKIM/DMARC records for Usesendy |

### 3.4 Deploy workflow (`.github/workflows/deploy.yml`, branch `chore/...`, commit `ci:`)

Trigger: push to `main` after CI is green, GitHub Environment `production` with required reviewers, `concurrency: deploy-production` without cancel. Steps: checkout; Bun; `bun run build` for the frontend with the production API URL; `rsync` `frontend/dist` to a release directory on the server and flip the `current` symlink; `ssh khunt@host 'deploy/deploy.sh <sha>'`. Secrets in the environment: `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_KEY`, `SSH_KNOWN_HOSTS` (host key pinned). Server-side `deploy/deploy.sh`: record the previous sha, `git fetch` and checkout the sha, `bun install --frozen-lockfile`, run `backup.sh` (pre-migration dump), `NODE_ENV=production bun run migrate`, `preflight`, `pm2 reload khunt-api --update-env`, poll `/health` for 30 s; on failure check out the previous sha and reload (never roll migrations back; write them expand-then-contract).

## 4. Production launch checklist

1. **Accounts and DNS:** domain bought (BRD excludes it); Cloudflare zone; R2 buckets `public`, `private`, `azkeja-backups`; custom domain on public; bucket CORS (PUT from the app origin); lifecycle: `uploads/` expires in 1 day; R2 token scoped to the three buckets; cache-purge token; Cache Rule on `media.`; SSL Full strict; Usesendy domain verified (SPF, DKIM, DMARC).
2. **Server:** hardening from 3.3; Bun, PM2, Postgres 16, nginx, ffmpeg, rclone; user `khunt`, repo checkout, `.env` `chmod 600`, `.pgpass`, gpg key (private half stored elsewhere), crontab installed, `pm2 startup`.
3. **App:** `bun run migrate` and `bun run seed` (the dev admin seed skips itself); first real Admin created out of band; preflight green; admin invites the agents; `PASS_REQUIRED` off at launch.
4. **Smoke on the real stack:** upload a photo (three WebP URLs, second fetch `CF-Cache-Status: HIT`, `Cache-Control` immutable); upload a 60 s video end to end including a rejected HEVC/oversize one; erase a photo and confirm 404 after purge; `req.ip` is the client, not Cloudflare or 127.0.0.1 (check a 429 per client); refresh cookie has `Secure` and `Path=/auth`; CORS rejects a foreign origin; a Usesendy mail arrives.
5. **Ops:** Uptime Kuma monitors and Discord/Teams alert tested by stopping PM2; healthcheck cron firing; backup ran, copied to R2, **restore tested** onto a scratch database; deploy and a deliberate failed deploy rollback rehearsed.
6. **Limits and cost:** Maps key restricted and budget alert set; R2 soft cap alert tested; storage under 10 GB free tier.
7. **Legal:** privacy notice live, ODPC registration decided, landlord permission form in use.

## 5. Work packages (disjoint file ownership)

| WP | Owner of (nobody else edits) | Depends on |
|---|---|---|
| **A Storage core** | `v1/lib/storage/**` (types, registry, cloudinary adapter, `r2.ts`, `images.ts`, `fake.ts`, contract tests); `v1/lib/cloudinary.ts` (shims only); `package.json`/`bun.lock` (adds `sharp`, `aws4fetch`); the storage block of `.envExample` | none. First task: prove `sharp` installs and runs under Bun on linux-x64 and in CI |
| **B Files cut-over** | migration `20261219180060_files_storage_driver.ts`; `modules/files/**` (keep the exported `uploadEvidence(auth, upload)` signature: the visits module builds on it); `lib/photo-urls.ts` (moved out of `public-catalogue.ts` by the foundation, which stays with the gating package); `jobs/purge-files.ts`. Updating the `photoUrls` call sites in `search`, `public-pages`, `listers`, `buildings` is phase B (applied by P1, from your wiring note) | A (types) |
| **C Video backend** | migration `20261219180061_videos.ts`; `modules/videos/**`; `lib/video/**` (ffprobe/ffmpeg wrapper); `lib/public-videos.ts`; `jobs/process-videos.ts`, `jobs/storage-usage.ts`; the router mount, rate-limit rows, test discovery, cron lines and env names are already done by the foundation (`modules/videos/routes.ts` is a mounted stub); the `videosForBuildings` embed in `public-pages` is phase B | A, B migration |
| **D Video frontend** | `frontend/src/components/videos/**`, `pages/BuildingVideosPage.tsx`, i18n keys for videos, route entry; `<VideoTours/>` embed lines in the building and unit pages are applied by whoever merges last | C contract |
| **E Prod config and deploy** | `v1/lib/validate-env-storage.ts` and the env tests; the one `CLOUDINARY_*` line of `v1/lib/validate-env.ts`; `scripts/preflight.ts`; `deploy/**` **except `deploy/crontab.example`** (done by the foundation; it has the `process-videos` and `storage-usage` lines), nginx, `deploy.sh`, `ecosystem` tweak, logrotate, server runbook `deploy/SERVER_SETUP.md`; `.github/workflows/deploy.yml`; wording of the storage and production sections of `.envExample` | A (names) |
| **F Docs** | `DATABASE_DESIGN.md` (files, videos), `backend/README.md`, root `CLAUDE.md` (records "prod: R2 + Contabo"), SRS notes | A to E done |

Env names for all four designs are already in `.envExample` (foundation). The payments boot rules are in `validate-env-payments.ts` (not yours). Your rules go in `lib/validate-env-storage.ts`, which `validate-env.ts` already calls; the only line you change in `validate-env.ts` is the production `CLOUDINARY_*` requirement.

**Migration order:** `...180060` files, `...180061` videos. No other area uses the 18xxxx range; the other ranges are in `00-reconciliation.md` 4.1.

**Test strategy:** unit (storage contract, sharp images, env matrix, ffprobe output parser on canned JSON, video state machine); integration (`videos.integration.ts` and updated `files.integration.ts` on the throwaway database with the fake provider, added to the runner list; presign, complete, cap, landlord forbidden, public list shows ready only, removal sets `purge_requested_at`); schema guards and the migration round-trip; frontend Vitest for the upload state machine with a mocked XHR. `process-videos` takes the provider and an `exec` function by injection, so CI needs no ffmpeg.

## 6. Open questions for the owner

1. Approve new dependencies `sharp`, `aws4fetch` and the system binary `ffmpeg`? Recommended: yes.
2. Domain and hostnames? Recommended: `<domain>` and `www` for the app, `api.` for the API (same registrable domain, so the `SameSite=Lax` refresh cookie works), `media.` for R2.
3. Video limits 100 MB / 120 s / 5 per building, and free for guests? Recommended: yes.
4. Where does Uptime Kuma run? Recommended: the existing Synergetic instance, off the VPS; Prometheus and Grafana after launch.
5. Production deploys: on push to `main` with a required reviewer? Recommended: yes.
6. Copy any staging Cloudinary content into prod? Recommended: no, prod starts empty.

## Implementation notes (Agent P4, 2026-12-17)

Branch `feature/release2-storage-video`. For the docs pass; `backend/README.md`, `DATABASE_DESIGN.md`, SRS and `CLAUDE.md` were not edited.

### sharp under Bun

`sharp@0.35.6` installs and runs under Bun 1.4.2 on linux-x64 (glibc) from prebuilt binaries delivered as optional dependencies (`@img/sharp-linux-x64`, `@img/sharp-libvips-linux-x64`). No postinstall script, no `trustedDependencies` entry, no system package. `bun install --frozen-lockfile` works, so **CI needs no change**. Verified: resize, WebP encode, `.rotate()`, and `limitInputPixels` rejecting a 9000x9000 image. Production (Ubuntu LTS, glibc) needs nothing extra. `ffmpeg`/`ffprobe` are not installed in CI: the job takes an injected `exec`.

### What was built (all in P4 owned files)

- `lib/storage/`: `types.ts` (interface), `index.ts` (registry: `getStorage(driver?)`, `uploadDriver()`, `setStorageProvider`, `refOfFile(row)`), `cloudinary-adapter.ts`, `r2.ts` (aws4fetch), `images.ts` (sharp variants, concurrency 2, 40 MP limit), `fake.ts`, `contract.ts` (shared tests). `lib/cloudinary.ts` keeps `getCloudinary`/`setCloudinaryClient`/`createCloudinaryClient`/`assetFolder`; `ResourceType` gained `video` and the client gained `videoUrl`, `videoPosterUrl`, `signUpload`, `resourceInfo`.
- `StorageProvider.signedDownloadUrl` is **async** (aws4fetch signs asynchronously); its only caller (`getFileDownload`) is async.
- `files.storage_driver` (migration `20261219180060`): the column **keeps `DEFAULT 'cloudinary'`** (the design drops the default). Seeds and other areas' tests insert `files` rows without naming a driver and are not ours to edit; `insertFile` always sets it explicitly. Checks widened (`video` resource type, `webp`/`mp4`/`mov` formats, `image/webp`, `video/mp4`, `video/quicktime`). `down` refuses if non-Cloudinary or video rows exist.
- `modules/files`: provider resolved per row; `insertFile` is now **exported** and takes a `StoredObject`; `uploadEvidence(auth, upload)` signature unchanged. `purge.ts` resolves the provider per row (`purgeFiles({ storage })`, and the old `{ client }` option still works). It now also keeps `videos` files and `service_providers.logo_file_id` files out of the orphan sweep (the logo case was a latent gap).
- `lib/photo-urls.ts`: `photoUrls(publicId, driver = uploadDriver())`. **Phase B** (P1 applies): the call sites in `search/service.ts`, `public-pages/service.ts` (3), `listers/service.ts`, `buildings/service.ts` must select `f.storage_driver` next to `public_id` and pass it. Until then the current upload driver is assumed, which is right while an environment holds one driver (dev and staging Cloudinary, production empty R2). Also in phase B: add `videosForBuildings(buildingIds, conn?)` from `lib/public-videos.ts` to the building and unit page payloads (`VideoTour { id, title, unitId, durationSeconds, recordedAt, poster {thumb,medium,full} | null, url }`). Note the argument order: ids first.
- Videos (migration `20261219180061`, table `videos` with an extra `attempts` column): `modules/videos` (routes as designed; `complete` is 202 for `processing`, 200 for `ready` in dev), `lib/video/` (limits, `ftyp` sniff, ffprobe parser, ffmpeg args, `Exec`), `modules/videos/process.ts` (`processNextVideo({ exec, storage })`), `jobs/process-videos.ts` (up to 5 per run), `modules/videos/storage-usage.ts` + `jobs/storage-usage.ts`, `notifications/templates-storage.ts` (N-70).
  - A poster is stored as an image set (`<prefix>/videos/<id>/poster/{thumb,medium,full}.webp`), not `poster-thumb.webp` as sketched, so one code path serves photos and posters.
  - Hard stop for new videos is **soft cap + 5 GB** (no new env name): 503 `STORAGE_BUDGET`.
  - A stale `uploading` row (older than 1 hour) no longer counts toward the per-building cap.
  - A video that crashes the job three times becomes `failed` / `processing_failed`. Removal while processing: the job's final update is a compare-and-swap, and the new objects are deleted again.
  - Cloudinary (managed) mode: `complete` trusts Cloudinary's own parsing (`format` mp4 or mov from the Admin API) instead of reading bytes; the magic-byte check runs in R2 (self) mode. No HEVC rejection: ffmpeg transcodes it to H.264.
- Env: `validate-env-storage.ts` (rules in its header; production needs R2, `TRUST_PROXY`, https non-local URLs, and refuses `RATE_LIMIT_ENABLED=0`, `SEED_DEV_*`, `INTEGRATION_SEND_MAIL`, `MAIL_TEST_ADDRESS`); `validate-env.ts` changed on one line (Cloudinary names required only for staging with a non-r2 driver). `findEnvWarnings` (Maps key or limit unset in production) is exported and **printed by `bun run preflight`, not at boot**, because the boot call site `validateEnv` is in `validate-env.ts`. `scripts/preflight.ts` (`bun run preflight`).
- Deploy: `deploy/deploy.sh`, `deploy/nginx/azkeja.conf.example`, `deploy/nginx/update-cloudflare-ips.sh`, `deploy/logrotate.khunt.example`, `deploy/SERVER_SETUP.md`, `deploy/LAUNCH_CHECKLIST.md`, `backup.sh` (rclone off-host copy, Kuma ping), `ecosystem.config.cjs` (768M), `.github/workflows/deploy.yml` (`workflow_run` after CI on `main`, environment `production` with required reviewers).

### Not verified (no real Cloudflare, Cloudinary or server was touched)

- **R2 presigned size enforcement.** An S3 presigned PUT cannot cap Content-Length (aws4fetch does not sign it), so a client can upload more than `sizeBytes`. Bounded by the 10-minute ticket, the check at `complete` (oversize object deleted, 413) and the bucket lifecycle rule (`uploads/` expires after 1 day). Whether R2 honours a signed Content-Length was not tested.
- R2 acceptance of `UNSIGNED-PAYLOAD` for streamed file uploads (used for the processed mp4), R2 presigned PUT/GET query signatures, and the Cloudflare cache-purge call shape, are tested against stubs only.
- Cloudinary signed form POST to `video/upload`, the Admin API `resources` lookup, and the `vc_h264,h_720` delivery URL are tested against fakes only. The browser must send the ticket's `fields` first and the file last.
- Real ffmpeg: the argument lists and the ffprobe parser are unit tested; nothing was transcoded. The nginx config, `deploy.sh`, `backup.sh` rclone path, the workflow and the runbook were syntax-checked only.
- `process-videos` has no memory cap of its own (ffmpeg runs under `nice`, one at a time).

### Decisions recorded for others

- Erasure: `purge-files` deletes erased files from R2 and purges the CDN; a failed purge throws, `purged_at` stays unset and the next night retries. A removed video requests purge immediately; its source file is purged after processing.
- The shell scripts' variables (`KUMA_PUSH_BACKUP`, `BACKUP_RCLONE_REMOTE`, `BACKUP_REMOTE_RETENTION_DAYS`, `WEB_*`) are documented in the script headers, as the reconciliation says.
