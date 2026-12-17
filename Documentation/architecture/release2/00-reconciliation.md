# Release 2: reconciliation, allocation and package plan

Status: 2026-12-17. Written with the release 2 foundation commit. **This file wins over designs 01 to 04** where they
disagree; the four designs were edited to match (see section 9). Owner decisions of 2026-12-17 apply: all release 2
features are built now, `PASS_REQUIRED` and `ASSISTED_SEARCH_ENABLED` default OFF, no rent on interest, no in-app
messages, e-mail only, admin-only lister onboarding, no geotagging, production follows the BRD and dev keeps what
exists. The architects' recommended defaults for their open questions are accepted as the owner's decisions.

## 1. What the foundation already delivered (do not redo it)

Backend (`backend/`):

| Item | Where |
|---|---|
| Widened `ck_notif_event` to `^N-[0-9]{2}$` (N-01 to N-99), once | `v1/migrations/20261219080029_widen_notification_events.ts` |
| Payments ledger schema (no notification check change) | `20261219090030_payments_ledger.ts`: `payment_charges`, `payment_events` (append-only), `payment_refunds`, view `v_payment_ledger` |
| Passes and the two settings rows | `20261219090031_passes.ts`: `passes`, `settings` `pass_price_kes` 200, `pass_duration_days` 14 |
| Entitlement, for real, with tests | `v1/lib/entitlement.ts`, `entitlement.test.ts`, `entitlement.integration.ts` |
| Feature flags | `v1/lib/feature-flags.ts`: `isPassRequired`, `isAssistedSearchEnabled`, `requireAssistedSearchEnabled` |
| Payments contract (types, purpose registry, port holder) | `v1/modules/payments/port.ts` (final), `register-purposes.ts` (closed list) |
| 12 empty router stubs, mounted | `v1/index.ts`; callback stub mounted in `app.ts` outside the api-v check |
| Rate-limit rows for every new money, upload, counter and public route; verbs `put`, `patch`, `delete` allowed | `v1/rate-limit-routes.ts` |
| Event constants N-20 to N-70 | `v1/lib/notify.ts` |
| One template map per area, merged by `templates.ts`; helpers in `template-kit.ts`; range test | `notifications/templates-{payments,assisted,engagement,storage}.ts`, `template-kit.ts`, `templates-registry.test.ts` |
| Privacy extension point (erasure and personal-data export) | `v1/lib/privacy-hooks.ts` and one stub per owner (section 4.8) |
| Env names (all optional in dev), payments rules in boot validation | `.envExample`, `v1/lib/validate-env-payments.ts` (+ test), `validate-env-storage.ts` (stub for P4) |
| 11 job stubs that only log, and their cron lines | `backend/jobs/*.ts`, `deploy/crontab.example` |
| Integration runner discovers every new `*.integration.ts` under `v1/` automatically | `scripts/run-integration-tests.ts` |
| Append-only guard for the release 2 tables, registered once | `v1/db/schema-guards.integration.ts` |
| Foundation schema test | `v1/db/release2-foundation.integration.ts` |
| `photoUrls` moved out of `public-catalogue.ts` so P1 and P4 never share a file | `v1/lib/photo-urls.ts` (re-exported by `public-catalogue.ts`) |

Frontend (`frontend/src/`): every new page registered as a lazy route in `routes/index.tsx` with a one-line placeholder
at its exact path; guards `components/auth/AdminRoute.tsx` and `AgentRoute.tsx` (+ test); nine empty i18n namespace
files registered in `i18n/messages.ts`; nine query-key blocks in `api/query-keys.ts`.

## 2. Clashes found and how they were resolved

| # | Clash | Resolution |
|---|---|---|
| a | Notification codes: 01 N-20..24; 02 N-30..36, 40, 41, 43, 44; 03 also N-30..33 | 01 and 02 unchanged. **03 renumbered to N-50 to N-53.** 04 needed one (storage budget alert): **N-70**. `ck_notif_event` widened once, in `20261219080029`; 01's 090030 and 02's 120040 and 03's 050 no longer touch it (03's migration 050 deleted). |
| b | 03 wants `lib/pass.ts` (`hasActivePass`, `activePassUserIds`, `requirePass`); 01 names `lib/entitlement.ts` | `lib/entitlement.ts` only. `activePassUserIds` added. **There is no `requirePass()` middleware**: handlers call `requireEntitlement(userId, feature, { buildingId })`. 03 edited. Semantics (differs from the raw data check): `hasActivePass` is true for everyone while `PASS_REQUIRED` is off, and for Admins and Azkeja agents; `hasActivePassRecord` is the raw check for `GET /me/pass`. |
| c | Viewings pass gate: 03 owns `modules/viewings/**`, 01 WP5 | 01 WP5 is empty. **P3** adds the two `requireEntitlement(..., 'viewing')` calls (`POST /space-types/:id/viewings`, `accept-counter`) and the off/free/pass tests in `engagement.integration.ts`. |
| d | Each design planned its own "WP0" edits of `v1/index.ts`, `rate-limit-routes.ts`, `validate-env.ts`, `.envExample`, `crontab.example`, `run-integration-tests.ts`, `lib/notify.ts`, `schema-guards`, `templates.ts` | All done by the foundation (section 1). Those files are **closed** (section 7). |
| e | Migration timestamps | No collisions: 080029; 090030 to 090033 (P1); 120040 to 120046 (P2); 150051 to 150054 (P3); 180060, 180061 (P4). 01's "others start at 090034" and 02's "skip if another area widened" dropped. Round trip passes. |
| f | Seed file `09_` used by both 02 and 03 | P2 `09_release2_money_settings.ts`, P3 `10_engagement_settings.ts` and `11_banner_slots.ts`. |
| g | 02 WP0 puts `modules/files/visit-photo.ts` and exports `insertFile` from `files/service.ts`; 04 owns `modules/files/**` and rewrites `insertFile` | P2 builds `modules/visits/photo.ts` on the **exported** `uploadEvidence(auth, upload)` (restricted file, server `createdAt` is the stamp, `MAX_UPLOAD_BYTES` applies, default 8 MB not 10). P4 keeps `uploadEvidence`'s signature. |
| h | `lib/public-catalogue.ts` owned by 01 WP3 (`gatePhone`) and by 04 WP-B (`photoUrls`) | `photoUrls` moved to `lib/photo-urls.ts` (P4). `public-catalogue.ts` stays P1's. |
| i | `search/{service,schemas}.ts`, `public-pages/service.ts`: 01 (gating) and 03 (`featured[]`, `rating`, services page) and 04 (video embed, photo URL call sites) | **P1 owns them in phase A.** P3 and P4 build their parts as functions in their own files and hand a wiring note; P1 applies the call-site lines in phase B (section 8). |
| j | Erasure: only 01 mentioned it; 02 (earnings, assisted searches, landlord phones), 03 (alerts, reviews, queue) all need it; all would edit `modules/data-requests/*` | `lib/privacy-hooks.ts`: each area fills its own hook file; `erasure.ts` and `export.ts` were changed once. **Gap for P2 and P3: their designs did not specify erasure behaviour; they must decide and record it** (section 10). |
| k | Payment handlers must be registered in the process that settles (the cron job, not only the API) | `modules/payments/register-purposes.ts` (closed) calls each owner's `registerXPurpose()`; P1 calls `registerAllPurposes()` from the callback route, lazy query and `jobs/settle-payments.ts`. |
| l | 02 assumed `registerChargePurpose(...)` and `getCharge(chargeId) -> { status }` on the port | The port is `registerPurpose` (01) plus **`getCharge(chargeId) -> { id, status, failureCode, mpesaReceipt } \| null` added to `PaymentsPort`**; tests install a fake with `setPaymentsPort`. 01 and 02 edited. |
| m | 01 `viewer.ts` also named `requireEntitlement` | `lib/entitlement.ts` owns `requireEntitlement(userId, ...)`. `lib/viewer.ts` (P1) exports `canSee`, `access` and `requireViewerEntitlement(viewer, feature, buildingId?)`. |
| n | `payment_events` is append-only but 01's erasure "masks payload phones" | Phones are masked **when the event is written**; erasure never updates events. `payment_charges.msisdn` is masked to the literal `erased` (allowed by `ck_pc_msisdn`). |
| o | `schema-guards`, `delete-policy`, `run-integration-tests`, `templates.ts` edited by 02 and 03 | Append-only tables pre-registered; the runner discovers tests; template maps split. No area edits these. Nobody should need a new `.del()`: use status columns. If one is unavoidable, ask the integrator. |
| p | Frontend: 01 WP7 and 03 U5 both edit Search, BuildingDetail, UnitDetail, Account, BuildingCard; 04 D edits building and unit pages | One owner for all shared existing pages and components: **F5** (section 6). |
| q | Frontend hook path: 01 says `hooks/usePass.ts`, the repo uses `hooks/queries/use-*.ts` | Follow the repo: `hooks/queries/use-pass.ts` and so on. |

## 3. Notification event codes (final)

| Range | Owner | Codes |
|---|---|---|
| N-01 to N-14 | release 1 | unchanged (N-05, N-06 retired, never reuse) |
| N-20 to N-29 | P1 | N-20 pass receipt, N-21 pass expiring in 24 h, N-22 payment failed, N-23 refund recorded, N-24 reconciliation anomaly (Admins) |
| N-30 to N-49 | P2 | N-30 hunter paid or payment expired, N-31 assigned, N-32 candidate shared / viewing, N-33 outcome, N-35 agent, N-36 Admins, N-40 earnings, N-41 visits due, N-43 caretaker report decision, N-44 landlord reward. Spare: N-34, N-37 to N-39, N-42, N-45 to N-49 |
| N-50 to N-69 | P3 | N-50 vacancy alert (was 03's N-30), N-51 review notice (N-31), N-52 ads ending (N-32), N-53 viewing booking and queue (N-33). Spare N-54 to N-69 |
| N-70 to N-79 | P4 | N-70 storage budget alert to Admins. Spare N-71 to N-79 |
| N-80 to N-99 | spare | allocate through the integrator |

Constants are in `lib/notify.ts`; a template map may define codes only inside its own range (`templates-registry.test.ts`).
03's migration 050 and its `modules/notifications/templates-engagement.ts` "B0" package are replaced by the stub plus P3 filling it.

## 4. Allocation

### 4.1 Migrations, in order

| Timestamp and name | Owner | Content |
|---|---|---|
| `20261219080029_widen_notification_events` | foundation (done) | `ck_notif_event` to N-01..N-99 |
| `20261219090030_payments_ledger` | foundation (done) | charges, events, refunds, ledger view |
| `20261219090031_passes` | foundation (done) | `passes`, settings rows |
| `20261219090032_search_free_indexes` | P1 | `ix_space_types_building_live`, `ix_buildings_published_listed` |
| `20261219090033_payment_reconciliation` | P1 | `payment_reconciliation_runs` (append-only) |
| `20261219120040_assisted_earnings_foundation` | P2 | `ck_avail_source` + `agent_visit`, `caretaker_report`; `assisted_agents`. **No notification check.** |
| `20261219120041_assisted_searches` | P2 | terms, searches, agreements, search charges |
| `20261219120042_assisted_search_work` | P2 | candidates, viewings, time entries |
| `20261219120043_earnings` | P2 | `earning_entries`, `earning_payouts`, view |
| `20261219120044_visits` | P2 | `building_visits`, `agent_building_assignments` |
| `20261219120045_caretaker_rewards` | P2 | consents, vacancy reports |
| `20261219120046_money_guards` | P2 | append-only and transition triggers (its tables are already in the schema-guard list) |
| `20261219150051_viewing_queue` | P3 | sessions, queue entries, `viewing_requests.session_id` |
| `20261219150052_vacancy_alerts` | P3 | alerts, signals, trigger on `availability_events` |
| `20261219150053_building_reviews` | P3 | reviews, `reports.review_id` |
| `20261219150054_featured_and_banners` | P3 | placements, `ad_campaigns` and metrics alterations |
| `20261219180060_files_storage_driver` | P4 | `files.storage_driver`, widened file checks |
| `20261219180061_videos` | P4 | `videos` |

Rules for all: a working `down` (the round-trip test runs over everything), named `ck_`/`ix_`/`ux_`, **every foreign key gets a plain (non-partial) index** (the schema guard lists exactly nine allowed exceptions and nobody adds one), no destructive change to applied migrations, nobody edits `ck_notif_event`. Migration 150053 (reviews) alters `reports` and 150051 alters `viewing_requests`; P1 and P2 do not touch those tables. 120040 alters `ck_avail_source`; P3's availability trigger accepts any `source`.

### 4.2 Seeds

`09_release2_money_settings.ts` (P2), `10_engagement_settings.ts` and `11_banner_slots.ts` (P3). Insert-if-missing, like `04_settings.ts`. P1's two settings rows are in its migration.

### 4.3 Environment variable names (all in `.envExample`, all optional in development)

| Owner | Names |
|---|---|
| Switches | `PASS_REQUIRED`, `ASSISTED_SEARCH_ENABLED` |
| P1 | `PAYMENTS_PROVIDER`, `MPESA_ENV`, `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_TRANSACTION_TYPE`, `MPESA_PARTY_B`, `MPESA_CALLBACK_BASE_URL`, `MPESA_CALLBACK_SECRET`, `MPESA_CALLBACK_IP_ALLOWLIST`, `MPESA_VERIFY_WITH_QUERY`, `PAYMENT_PENDING_TTL_SECONDS` |
| P2 | none beyond `ASSISTED_SEARCH_ENABLED` (rates are `settings` rows) |
| P3 | none (the unsubscribe token uses the auth secret) |
| P4 | `STORAGE_DRIVER`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_PUBLIC`, `R2_BUCKET_PRIVATE`, `R2_PUBLIC_BASE_URL`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN`, `VIDEO_MAX_BYTES`, `VIDEO_MAX_SECONDS`, `VIDEO_MAX_PER_BUILDING`, `FFMPEG_BIN`, `FFPROBE_BIN`, `STORAGE_SOFT_CAP_GB` |

A new name that is truly needed is added by its owner inside that owner's marked section of `.envExample` (the env test fails otherwise). `deploy/` script variables (`KUMA_PUSH_*`, backup bucket) are documented in the scripts' headers, not here.

Boot validation (names only): foundation wrote the payments rules (`validate-env-payments.ts`: provider is unset, `fake` or `daraja`; production refuses `fake`; `daraja` needs every `MPESA_*` name and a 32-character callback secret; production with `PASS_REQUIRED` or `ASSISTED_SEARCH_ENABLED` on needs `daraja`). **P4** writes the storage and production rules in `validate-env-storage.ts` and removes the production `CLOUDINARY_*` requirement from `validate-env.ts` (its only edit there).

### 4.4 Feature flags

| Flag | Default | Read by | Effect off |
|---|---|---|---|
| `PASS_REQUIRED` | off | `isPassRequired()`; `lib/entitlement.ts` | everything free, identical to release 1 |
| `ASSISTED_SEARCH_ENABLED` | off | `isAssistedSearchEnabled()`; `requireAssistedSearchEnabled()` | every assisted-search route answers 404 `FEATURE_DISABLED`. P2 applies the middleware **inside its router, per path prefix** (never `router.use(gate)` at the mount: that would 404 every other route) |

Both are read per call; restart to flip.

### 4.5 `lib/entitlement.ts` (final signatures)

```ts
export type EntitlementFeature = 'vacancies' | 'contact' | 'viewing';
export { isPassRequired };                        // (env?: Env) => boolean, from lib/feature-flags.ts
export function hasActivePassRecord(userId: string, conn?: Knex | Knex.Transaction): Promise<boolean>;      // raw data, ignores switch and roles
export function activePassUserIds(userIds: readonly string[], conn?: Knex | Knex.Transaction, env?: Env): Promise<Set<string>>;
export function hasActivePass(userId: string, conn?: Knex | Knex.Transaction, env?: Env): Promise<boolean>; // switch off, Admin, Azkeja agent, or pass
export interface RequireEntitlementOptions { buildingId?: string; conn?: Knex | Knex.Transaction; env?: Env }
export function requireEntitlement(userId: string | null, feature: EntitlementFeature, options?: RequireEntitlementOptions): Promise<void>;
```

`requireEntitlement`: nothing while the switch is off; 401 `UNAUTHORIZED` for a guest; 403 `PASS_REQUIRED` with `data: { requirement, loggedIn: true }` otherwise; a maintainer of `buildingId` passes for that building only. Callers pass `req.auth?.user.id ?? null`. Bypass: Admin and role `agent` with `agent_type = 'agent'` (caretakers and landlords get none). Active pass: `revoked_at IS NULL AND starts_at <= now() < expires_at`.

### 4.6 Route mounts (module, what it serves, mounted in)

All routers are empty stubs `createXRouter(): Router` plus a default export; absolute paths, mounted once with `router.use(x)` in `v1/index.ts`.

| Module path | Owner | Serves | Mount |
|---|---|---|---|
| `modules/payments/callback-routes.ts` | P1 | `POST /:secret` | `app.ts` at `/payments/mpesa/callback`, **outside the api-v check**, after `express.json()` |
| `modules/payments/routes.ts` | P1 | `/payments/charges[/:id]`, `/admin/payments/*` | v1 |
| `modules/passes/routes.ts` | P1 | `/me/pass`, `/passes/purchase`, `/admin/passes*` | v1 |
| `modules/assisted-search/routes.ts` | P2 | `/assisted-searches*`, `/agent/assisted-*`, `/admin/assisted-*` | v1 |
| `modules/earnings/routes.ts` | P2 | `/me/earnings`, `/admin/earnings/*` | v1 |
| `modules/visits/routes.ts` | P2 | `/visits/photos`, `/buildings/:id/visits`, `/agent/visits*`, `/admin/visits/*`, `/admin/buildings/:id/visit-agent` | v1 |
| `modules/vacancy-reports/routes.ts` | P2 | `/caretaker/vacancy-reports`, `/agent/vacancy-reports*`, reward consent, `/admin/vacancy-reports` | v1 |
| `modules/viewing-queue/routes.ts` | P3 | `/buildings/:id/viewing-sessions`, `/viewing-sessions/*`, `/viewings/:id/queue-position`, `/viewing-queue-entries/*` | v1 |
| `modules/alerts/routes.ts` | P3 | `/alerts*` | v1 |
| `modules/reviews/routes.ts` | P3 | `/buildings/:id/reviews*`, `/reviews/:id/reports`, `/admin/reviews*` | v1 |
| `modules/ads/routes.ts` | P3 | `/ads/*`, `/admin/ads/*` | v1 |
| `modules/videos/routes.ts` | P4 | `/buildings/:id/video-tours`, `/buildings/:id/videos`, `/videos/:id*` | v1 |

Existing routers (`viewings`, `reports`, `search`, `public-pages`, `listers`, `files`) stay where they are and belong to the package that owns the module (section 5). Every `/admin/...` path already passes the admin guard of the `/admin` router.

### 4.7 Rate-limit groups (added; owners add nothing)

`payments` (moderate): purchase, charge reads, accept-and-pay. `uploads` (moderate): visit photos, admin ad images, video create and complete. `bookings`, `reviews`, `ads-events` (moderate); `alerts-unsubscribe` (strict); `ads`, `public-pages` for banners, reviews list, video tours (generous). The Daraja callback is deliberately not limited by IP.

### 4.8 Extension points (use these instead of editing shared files)

| Need | Extension point |
|---|---|
| Notification text | your own `notifications/templates-<area>.ts` map (codes inside your range) |
| Erasure and data export | your own `privacy.ts`: P1 `modules/payments/privacy.ts`, P2 `modules/assisted-search/privacy.ts`, P3 `modules/alerts/privacy.ts` (`PrivacyHook`: `precheckErasure`, `erase`, `exportSection`) |
| Charge purposes | `registerPurpose` in your `payment-handler.ts` (`modules/passes/`, `modules/assisted-search/`) |
| Payments in tests | `setPaymentsPort(fake)` from `payments/port.ts`; P1's `payments/test-helpers.ts` is for P1's own tests |
| Integration test files | create `*.integration.ts` in your module: auto-discovered, run on the shared throwaway DB alphabetically after the release 1 files. A file must clean up or namespace its own data and must not assume an empty table |
| Feature switches | `lib/feature-flags.ts` |

## 5. Backend packages (one agent each; all start from the foundation commit, in parallel)

Common rules: private database only (`khunt_wt_<area>`); `bun run test` and `bun run test:integration`, never a bare `bun test`; commits `feat(scope): description` ending with the Co-Authored-By line; no push, PR or merge; new dependencies only in P4; no edit of an applied migration; your branch name `feature/release2-<area>`; your design file gets an "Implementation notes" section appended (docs for the final docs pass: you do **not** edit `backend/README.md`, `DATABASE_DESIGN.md`, SRS or `CLAUDE.md`).

### Agent P1: design 01 (payments, passes, gating, search rework)

Owns:
- migrations `20261219090032`, `20261219090033`
- `v1/modules/payments/**` (including `port.ts`: additive changes only, P2 depends on it), `v1/modules/passes/**`
- `v1/lib/viewer.ts`, `v1/middlewares/viewer.ts`, `v1/lib/entitlement.ts` (additive only; signatures are fixed), `v1/lib/validate-env-payments.ts` and its test
- `v1/jobs/settle-payments.ts`, `reconcile-payments.ts`, `remind-pass-expiry.ts`
- `v1/modules/notifications/templates-payments.ts` and its test file (new file, not `notifications.test.ts`)
- gating: `modules/public-pages/**`, `modules/listers/**`, `lib/public-catalogue.ts`, `modules/search/**` (service, schemas, fixtures, tests, performance test with both modes)
- `modules/payments/privacy.ts` (pending charge refuses erasure, revoke passes with `account_erased`, mask `msisdn` to `erased`)
- the call-site lines in phase B (section 8)

Must NOT touch: `modules/viewings/**` (P3), any other area's module, the closed files (section 7), `modules/data-requests/*` (use the hook), `lib/photo-urls.ts` and `modules/files/**` (P4).
Depends on: foundation only. Publishes `port.ts` first (it already exists), so P2 codes against it.
Tests: the `describe.each(['off','free','pass'])` modes for `public-pages` and `search` only (viewings and engagement belong to P3).

### Agent P2: design 02 (assisted search, earnings, visits, vacancy reports)

Owns:
- migrations `20261219120040` to `20261219120046`, `seeds/09_release2_money_settings.ts`
- `v1/lib/earnings.ts`, `v1/lib/agent-guard.ts`
- `v1/modules/assisted-search/**` (including `payment-handler.ts`, `privacy.ts`, `capacity.ts`), `modules/earnings/**`, `modules/visits/**` (including `photo.ts` on top of `uploadEvidence`), `modules/vacancy-reports/**`
- `v1/jobs/assisted-housekeeping.ts`, `accrue-building-earnings.ts`, `visit-reminders.ts`
- `v1/modules/notifications/templates-assisted.ts` and its test file

Must NOT touch: `modules/files/**` (P4; use the exported `uploadEvidence`), `modules/availability/**` (call `lockLiveSpaceTypes`, `applyVacantCount`, `lockBuildingRow` as exported), `modules/viewings/**` (call `requestViewing`/`notifyEach` as exported), `modules/payments/**` (use `getPaymentsPort()` and `registerPurpose`), the closed files, `modules/data-requests/*`.
Depends on: `port.ts` (exists). Tests use an in-memory fake port (`setPaymentsPort`) kept in `modules/assisted-search/test-fakes.ts`.
Notes: all assisted-search routes sit behind `requireAssistedSearchEnabled()` per prefix; earnings, visits and vacancy reports are not behind it. Visit photo limit is `MAX_UPLOAD_BYTES` (default 8 MB).

### Agent P3: design 03 (viewing queue, alerts, reviews, featured, banners)

Owns:
- migrations `20261219150051` to `20261219150054`, `seeds/10_engagement_settings.ts`, `seeds/11_banner_slots.ts`
- `v1/modules/viewing-queue/**`, `modules/viewings/**` (queue service changes **and the pass gate**: `requireEntitlement(userId, 'viewing')` on `POST /space-types/:id/viewings` and `accept-counter`, plus the three-mode tests in `engagement.integration.ts`), `modules/alerts/**` (incl. `privacy.ts`; create and send call `requireEntitlement`/`hasActivePass`/`activePassUserIds`), `modules/reviews/**`, `modules/reports/**`, `modules/ads/**`
- `v1/lib/engagement-events.ts`, `lib/engagement.ts`, `lib/catalogue.ts` (only P3 edits them)
- `v1/jobs/viewing-maintenance.ts`, `dispatch-vacancy-alerts.ts`, `expire-ads.ts`
- `v1/modules/notifications/templates-engagement.ts`, `notifications/deliver.ts` (the `pass_inactive` re-check) and tests in new files
- the **functions** for search and public pages, in its own files: featured picker, rating summaries, services ordering and labels, banner endpoint (suggested `modules/ads/featured.ts`, `modules/reviews/summary.ts`), plus a wiring note listing each call site

Must NOT touch: `modules/search/**`, `modules/public-pages/**`, `modules/listers/**`, `lib/public-catalogue.ts` (P1), the closed files, `modules/data-requests/*`, `notifications/templates.ts`.
Depends on: foundation; `lib/entitlement.ts` is final.
Notes: the availability trigger must treat every `source` (including P2's `agent_visit`, `caretaker_report`) as a normal count change. Alert dedupe uses `payload->>'dedupeKey'`.

### Agent P4: design 04 (storage, video, production setup)

Owns:
- migrations `20261219180060`, `20261219180061`
- `v1/lib/storage/**`, `v1/lib/cloudinary.ts` (shims), `v1/lib/photo-urls.ts`, `v1/modules/files/**`, `v1/jobs/purge-files.ts`
- `v1/modules/videos/**`, `v1/lib/video/**`, `v1/lib/public-videos.ts`, `v1/jobs/process-videos.ts`, `jobs/storage-usage.ts`
- `v1/lib/validate-env.ts` (only the production Cloudinary line), `v1/lib/validate-env-storage.ts` and the env tests
- `v1/modules/notifications/templates-storage.ts` (N-70) and its test file
- `scripts/preflight.ts`, `deploy/**` **except `deploy/crontab.example`**, `.github/workflows/deploy.yml`, `deploy/SERVER_SETUP.md`
- `backend/package.json`, `bun.lock` (adds `sharp`, `aws4fetch`; **the only package that may**), and its two sections of `.envExample` (storage, video; wording only)
- the photo-URL call-site changes and the `videosForBuildings` embed line, applied in phase B

Must NOT touch: `lib/public-catalogue.ts`, `modules/public-pages/**`, `modules/search/**`, `modules/listers/**`, `modules/buildings/**` (P1/others; their `photoUrls(publicId)` calls keep compiling because `photoUrls` keeps its signature until phase B), the other areas' env sections, `deploy/crontab.example`, the closed files.
First task (design 04): prove `sharp` installs and runs under Bun on linux-x64 and in CI; owner approval of `sharp`, `aws4fetch` and `ffmpeg` is assumed (recommended default accepted).
`process-videos` takes the provider and an `exec` function by injection, so CI needs no ffmpeg.

## 6. Frontend packages (start after the foundation; backends may still be stubs: code against the designed contracts)

Foundation guarantees: routes, guards, placeholders, i18n files and query-key blocks exist. During phase A **nobody edits** `routes/index.tsx`, `i18n/messages.ts`, `App.tsx`, `components/layout/**`; `api/query-keys.ts` may be edited only inside your own block. Repo conventions apply (TanStack Query hooks under `hooks/queries/use-<area>.ts`, `api/<area>.ts`, `types/<area>.ts`, react-hook-form + zod, Sonner, `ProtectedRoute`).

| Agent | Design | Owns (overwrite the placeholder at the exact path) | Route (guard) |
|---|---|---|---|
| F1 | 01 | `pages/PassPage.tsx`; `components/pass/**`; `components/account/MyPassCard.tsx`; `components/shared/Locked.tsx`; `hooks/queries/use-pass.ts`; `api/pass.ts`; `types/pass.ts`; `i18n/pass.ts` | `/pass` (login) |
| F2 | 02 | assisted search: `pages/AssistedSearchPage.tsx`, `AssistedSearchDetailPage.tsx`, `AssistedSearchAgentQueuePage.tsx`, `AssistedSearchAgentWorkspacePage.tsx`, `pages/admin/AssistedSearchQueuePage.tsx`, `AssistedSearchAdminDetailPage.tsx`, `AssistedSearchSettingsPage.tsx`; earnings: `pages/EarningsPage.tsx`, `pages/admin/EarningsSummaryPage.tsx`, `EarningsPersonPage.tsx`; visits: `pages/VisitsDuePage.tsx`, `VisitsRecordPage.tsx`, `VisitsReportReviewPage.tsx`, `VisitsRewardConsentPage.tsx`, `CaretakerReportsPage.tsx`, `pages/admin/VisitsCoveragePage.tsx`; `components/{assisted-search,earnings,visits}/**`; `api/`, `hooks/queries/`, `types/` and `i18n/` files of those three areas | see table below |
| F3 | 03 | `pages/ViewingsPage.tsx`, `pages/lister/ViewingSessionsPage.tsx`, `pages/AlertsPage.tsx`, `pages/AlertUnsubscribePage.tsx`, `pages/admin/ReviewModerationPage.tsx`, `pages/admin/ads/{AdCampaigns,AdPlacements,AdProviders,AdSlots,AdReport}Page.tsx`; `components/{viewing,alerts,reviews,ads}/**`; `api/`, `hooks/queries/`, `types/`, `i18n/` of viewing-queue, alerts, reviews, ads | see table below |
| F4 | 04 | `pages/BuildingVideosPage.tsx`; `components/videos/**` (including the `<VideoTours/>` embed component); `api/videos.ts`; `hooks/queries/use-videos.ts`; `types/videos.ts`; `i18n/videos.ts` | `/lister/buildings/:buildingId/videos` (lister guard; uploads only for agent and Admin, landlords view) |
| F5 | all | the **shared existing pages and components**: `pages/{Home,Search,BuildingDetail,UnitDetail,Services,Account}Page.tsx`, `components/search/BuildingCard.tsx`, `components/buildings/**`, `components/layout/**`, `lib/building-summary.ts`, the call modal, `App.tsx`, nav links; mounts the components of F1 to F4 per their wiring notes; `Locked` lock states; `routes/index.tsx` only if a route must change | none new |

Run order: F1 to F4 in parallel; F5 last (after phase B of the backend, so the payloads it reads exist).

Route registration (done): guards are `P` = `ProtectedRoute`, `A` = `AgentRoute` (agent role or Admin; agent-type-specific pages check `agentType` themselves), `D` = `AdminRoute`, `L` = `ListerRoute`.

| Path | Page | Guard |
|---|---|---|
| `/pass` | `PassPage` | P |
| `/assisted-search`, `/assisted-search/:searchId` | `AssistedSearchPage`, `AssistedSearchDetailPage` | P |
| `/viewings` | `ViewingsPage` | P |
| `/alerts` | `AlertsPage` | P |
| `/alerts/unsubscribe` | `AlertUnsubscribePage` | public (e-mail link) |
| `/lister/buildings/:buildingId/viewing-sessions` | `lister/ViewingSessionsPage` | P, L |
| `/lister/buildings/:buildingId/videos` | `BuildingVideosPage` | P, L |
| `/earnings` | `EarningsPage` | P, A |
| `/agent/assisted-searches`, `/agent/assisted-searches/:searchId` | `AssistedSearchAgentQueuePage`, `AssistedSearchAgentWorkspacePage` | P, A |
| `/agent/visits`, `/agent/visits/:buildingId/new` | `VisitsDuePage`, `VisitsRecordPage` | P, A |
| `/agent/vacancy-reports` | `VisitsReportReviewPage` | P, A |
| `/agent/buildings/:buildingId/reward-consent` | `VisitsRewardConsentPage` | P, A |
| `/caretaker/vacancy-reports` | `CaretakerReportsPage` | P, A (page checks caretaker) |
| `/admin/assisted-searches`, `/:searchId`, `/admin/assisted-search/settings` | `admin/AssistedSearchQueuePage`, `AssistedSearchAdminDetailPage`, `AssistedSearchSettingsPage` | P, D |
| `/admin/earnings`, `/admin/earnings/:userId` | `admin/EarningsSummaryPage`, `EarningsPersonPage` | P, D |
| `/admin/visits` | `admin/VisitsCoveragePage` | P, D |
| `/admin/reviews` | `admin/ReviewModerationPage` | P, D |
| `/admin/ads/{campaigns,placements,providers,slots,report}` | `admin/ads/Ad{Campaigns,Placements,Providers,Slots,Report}Page` | P, D |

i18n namespaces (`i18n/<file>.ts`, exports `en<Name>` and `sw<Name>`, key prefix in brackets): `pass` [pass], `assisted-search` [assistedSearch], `earnings` [earnings], `visits` [visits], `viewing-queue` [viewingQueue], `alerts` [alerts], `reviews` [reviews], `ads` [ads], `videos` [videos]. Query-key blocks in `api/query-keys.ts`: `pass`, `assistedSearch`, `earnings`, `visits`, `viewingQueue`, `alerts`, `reviews`, `ads`, `videos`.

Design 01 specifies no admin payments UI (only the API); if wanted later the slot is `pages/admin/PaymentsPage.tsx`, not registered now.

## 7. Closed files (foundation-owned; nobody edits them in phase A)

`v1/index.ts`, `app.ts`, `v1/rate-limit-routes.ts`, `v1/lib/notify.ts`, `v1/lib/feature-flags.ts`, `v1/lib/privacy-hooks.ts`, `v1/modules/notifications/templates.ts` and `template-kit.ts`, `v1/modules/payments/register-purposes.ts`, `v1/lib/validate-env-payments.ts` (P1 may extend), `scripts/run-integration-tests.ts`, `.envExample` (owners edit only their marked section), `deploy/crontab.example`, `v1/db/schema-guards.integration.ts`, `v1/db/delete-policy.test.ts`, `v1/db/migrations-roundtrip.integration.ts`, `v1/modules/data-requests/*`, `backend/README.md`, `Documentation/architecture/DATABASE_DESIGN.md`, SRS files, root `CLAUDE.md`, and on the frontend `routes/index.tsx`, `i18n/messages.ts`, `App.tsx`. If one of them truly needs a change, tell the integrator in your final report instead of editing.

## 8. Phases and merge order

- **Phase A (parallel):** P1, P2, P3, P4 and F1 to F4. Owned files are disjoint (sections 5 and 6), so branches merge without conflicts. Recommended merge order into `staging`: P1, P2, P3, P4 (P4 last because it changes `package.json`/`bun.lock`), then F1 to F4.
- **Phase B (after P1 to P4 are merged; P1 as owner of the files):** apply the wiring notes of P3 and P4 to `modules/search/**`, `modules/public-pages/**`, `modules/listers/**`: P3's `featured[]`, `rating`, services ordering and labels (respecting P1's free versus pass mode: a featured card must carry no vacancy data for a free viewer); P4's `videosForBuildings` embed and the `photoUrls` call sites (pass `storage_driver`), which may also touch `modules/buildings/service.ts`. One agent, one pass, then the search invariance tests of P3 re-run on the merged code.
- **Phase C:** F5, then the docs pass (design 01 WP8, 02 WP-Z, 04 WP-F: SRS v0.3, `DATABASE_DESIGN.md`, `backend/README.md` tables and `CLAUDE.md` notes), written from the "Implementation notes" sections.

## 9. What changed in each design

- **01:** migration list (090030/090031 done by the foundation, no widening, "others start at 090034" removed); file for the pass is `lib/entitlement.ts` with `activePassUserIds`; viewer exports; `getCharge`; registry lives in `port.ts`; erasure through the privacy hook; events never rewritten; viewings gate and tests moved to P3; WP table split into P1 and the foundation.
- **02:** no `ck_notif_event` change; WP0 split (foundation versus P2); PaymentsPort assumptions answered; visit photo through `uploadEvidence` (8 MB); seed file name; erasure gap noted; templates in `templates-assisted.ts`.
- **03:** N-30..33 become N-50..53; migration 050 removed; `lib/pass.ts` and `requirePass` replaced by `lib/entitlement.ts`; B0 and B5 packages replaced by the foundation, P3 and the phase B wiring; search and public-pages edits deferred to phase B; `viewings` gate owned here; seeds renamed.
- **04:** N-70 allocated; the shared `index.ts`, rate-limit, runner and crontab edits are done; `validate-env.ts` split into `validate-env-storage.ts`; `photoUrls` moved to `lib/photo-urls.ts`; phase B call sites; the only package allowed to change `package.json`.

## 10. Gaps the architects did not cover (decide and record in your implementation notes)

1. **Erasure of release 2 data** (P2 and P3, via their privacy hook): open assisted search (refuse or cancel), earnings and payout rows (retention as financial records, name already anonymised), `landlord_phone` on candidates (third party, drop on close), alerts (deactivate), reviews (kept, author already anonymised), queue labels. P1's retention default: 7 years for ledger rows.
2. **Admin UI for payments and passes** is not designed (API only).
3. **`ASSISTED_SEARCH_ENABLED` and the frontend:** F2 pages must handle 404 `FEATURE_DISABLED` as "not available" and F5 should hide entry points while off (the flag state is not yet exposed to the browser; if needed, P2 adds a `GET /assisted-searches/terms` answer that says so).
4. **Jobs are stubs.** The cron lines already run them and succeed doing nothing until each owner replaces the body.
5. **Daraja go-live, paybill or till, domain and hostnames** remain business items (design 01 Q5, design 04 Q2).
