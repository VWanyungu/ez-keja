# Release 2 design 03: engagement and advertising

Scope: BR6 viewing queue, BR12 vacancy alerts, BR11 reviews, BR13 featured placement, BR14 banners. Design only, nothing built. Advertising is no longer on hold (owner, 2026-12-17): WP-B5 removes that line from `CLAUDE.md` and `backend/README.md`. Ad sales, invoicing and payment stay OFFLINE (BR-026): the system records campaigns, periods, agreed prices and delivery counts only.

## 0. Needs from other designs

- `lib/pass.ts` (payments owner): `hasActivePass(userId)` (true for everyone while `PASS_REQUIRED` is off, true for admins), `activePassUserIds(ids): Promise<Set<string>>` (one query, for the alert job), `requirePass()` middleware answering 403 `PASS_REQUIRED`. My routers take them as injectable deps, like `createViewingsRouter(deps)`.
- The pass is checked when a hunter books or creates an alert, and when an alert is sent. Never at the viewing itself: a pass that lapses after booking does not cancel it.
- Event codes `N-30` vacancy alert, `N-31` review notice, `N-32` ads ending (Admins), `N-33` viewing booking and queue notices are reserved here. `ck_notif_event` allows only `N-01..N-14`; migration 050 widens it to `^N-[0-9]{2}$` for all Release 2 designs (skip if another design did).

## 1. Decisions

| # | Decision |
|---|---|
| D1 | A viewing "session" (window) per building with slots. A booking is a normal `viewing_requests` row, already `accepted`, with `session_id`. Vacancy checks, `closeSpaceTypeDemand`, expiry and the list endpoint keep working; `responded_by` = session creator (publishing the window is the pre-approval) so `ck_vr_responded` is untouched. |
| D2 | Walk-ins are `viewing_queue_entries` rows recorded by a maintainer. Queue order is a pure function computed on read, never stored. A booking is in the queue only while its request is `accepted`. |
| D3 | "Landlord agrees to priority" is `buildings.viewing_priority_agreed`, set by maintainers or Admin (an agent records the landlord's consent, BR9), audited, and copied to `viewing_sessions.priority_enabled` at creation so a later change cannot reorder people already waiting. |
| D4 | Alerts: a trigger on `availability_events` fills a `vacancy_signals` outbox; a cron job dispatches. The trigger sees every count path (set, confirm, follow-up, create, restore, publish) in the same transaction without editing the `availability`, `space-types` or `buildings` services. |
| D5 | Reviews need a completed viewing of that building; not pass-gated (a 14-day pass should not decide who may review afterwards). One per hunter and building, whole stars 1 to 5. |
| D6 | Featured and banners never enter the search keyset stream: `featured[]` is a separate array on page 1, banners come from their own endpoint. |
| D7 | New `featured_placements` (one row = one subject, one area, one period, one price). Banners reuse `ad_campaigns` and `banner_slots`. |
| D8 | The server sets `label` (`featured` or `sponsored`) on every paid item; the UI maps it to English and Kiswahili text. |
| D9 | Impressions count when the server hands an item out (`no-store`); clicks via a redirect endpoint and a beacon. No cookie, user id or IP stored. Limit: "served", not "seen". |

## 2. Data model

Conventions as `DATABASE_DESIGN.md`: `app_uuidv7()` keys, `timestamptz`, RESTRICT FKs, named `ck_`/`ix_`/`ux_`, every FK indexed, `touchUpdatedAt`, no `.del()` (soft status).

Migrations: `20261219150050_notification_event_codes`, `...051_viewing_queue`, `...052_vacancy_alerts`, `...053_building_reviews`, `...054_featured_and_banners` (each with a working `down`).

### 2.1 Viewing queue (051)

| Table | Columns and rules |
|---|---|
| `buildings` (alter) | `viewing_priority_agreed boolean default false`, `viewing_priority_agreed_at timestamptz`. |
| `viewing_sessions` | `building_id`, `starts_at`, `ends_at` (max 8 h, after start), `slot_minutes` 5..120 (15), `capacity_per_slot` 1..10 (2), `priority_enabled`, `status` open/cancelled, `cancelled_at`, `created_by`. Index `(building_id, starts_at) WHERE status='open'`. |
| `viewing_requests` (alter) | `session_id` FK (partial index), `reminder_sent_at`. `requested_for` = slot start. |
| `viewing_queue_entries` | `session_id`, `kind` booking/walk_in, `viewing_request_id` (unique, nullable), `walk_in_label` 1..40 chars (a first name or "Hunter 3", never a phone), `space_type_id` nullable, `status` waiting/called/viewed/no_show/cancelled, `arrived_at`, `called_at`, `finished_at`, `recorded_by`. Check: booking has request and no label; walk_in has label and `arrived_at`. |
| `settings` (seed) | `viewing_arrival_grace_min` 15, `viewing_noshow_limit` 3, `viewing_noshow_block_days` 14, `viewing_max_upcoming` 3, `viewing_priority_streak` 3. |

### 2.2 Vacancy alerts (052)

| Table | Columns and rules |
|---|---|
| `vacancy_alerts` | `user_id`, `area_id` or (`center_lat`, `center_lng`, `radius_km` 0.5..25) (exactly one), `rent_min`, `rent_max`, `currency_id` (required with rent), `category_id`, `is_active`, `deleted_at`. Max 5 live per user (service). |
| `vacancy_signals` | `space_type_id`, `building_id`, `availability_event_id` (unique), `new_count`, `processed_at`. Trigger `trg_availability_vacancy_signal` AFTER INSERT on `availability_events` when `coalesce(old_count,0)=0 AND new_count>0` for `created`, `count_changed`, `restored`, `published`. |
| `vacancy_alert_log` | `alert_id`, `space_type_id`, `notification_id`, `created_at`; index `(alert_id, space_type_id, created_at DESC)` for the cooldown. |

Unsubscribe token is stateless: `HMAC-SHA256(getAuthSecret(), 'alert:' + alertId)`. Nothing to store or erase.

### 2.3 Reviews (053)

| Table | Columns and rules |
|---|---|
| `building_reviews` | `building_id`, `author_id`, `viewing_request_id` (the qualifying viewing, kept as evidence), `rating` 1..5, `body` null or 10..2000 chars, `status` published/hidden/withdrawn, `hidden_reason`, `hidden_by`, `hidden_at`, `edited_at`. `UNIQUE (building_id, author_id)`; hidden needs reason, by, at. Index `(building_id, created_at DESC, id DESC) WHERE status='published'`. Withdraw blanks the body, keeps the row. |
| `reports` (alter) | `review_id` FK; target arc `num_nonnulls(building_id, space_type_id, review_id)=1`; reasons add `abusive`, `fake`, `personal_info`; `ux_reports_open_review (client_id, review_id) WHERE status='open'`. |

### 2.4 Featured and banners (054)

| Table | Columns and rules |
|---|---|
| `featured_placements` | `building_id` or `provider_id` (arc), `area_id` (the location), `starts_on`, `ends_on`, `status` draft/active/paused/ended, `price_kes_per_month`, `free_until date`, `billing_reference` (offline invoice or M-Pesa code), `notes`, `status_reason`, `created_by`. Same date and "active needs dates" checks as `ad_campaigns`. Overlap of subject and area refused by the service under `pg_advisory_xact_lock` (409 `PLACEMENT_OVERLAP`); no `btree_gist` needed. Index `(area_id, starts_on, ends_on) WHERE status='active'`. |
| `ad_campaigns` (alter) | `monthly_price_kes int default 0`, `billing_reference`, `notes`, `status_reason`. A renewal is an audited change of `ends_on`. |
| `banner_slots` (alter, seed `09_banner_slots`) | `list_price_kes`. Slots `home_top` 5,000, `search_inline` 3,500, `building_detail` 2,500. |
| `ad_daily_metrics` (alter) | `placement_id` FK; subject arc over campaign, provider, placement; `ux_adm_placement_day`. Still no user column (BR-024). |
| `settings` (seed) | `featured_price_building_kes` 1500, `featured_price_provider_kes` 1000, `featured_free_months` 3 (admin form default), `featured_max_per_search` 3, `review_min_for_average` 3. |

## 3. Behaviour

### 3.1 Viewing queue

- Maintainers or Admin create sessions; hunters pick a slot and one space type. Capacity is checked under `FOR UPDATE` on the session row (`SLOT_FULL`).
- Booking rules: not your own building; space type vacant and building published (existing `assertOpenForContact`); one booking per session; at most 3 upcoming; cutoff 1 h before; at most 30 days ahead; blocked 14 days after 3 no-shows in 30 days.
- Arrival is marked by the maintainer (no geotagging, no self check-in). Walk-ins are created already arrived.
- `orderQueue(entries, now, priorityEnabled, streak)`: (1) priority off: by `arrived_at`. (2) priority on: bookings arriving from 15 min before their slot to 15 min after it go first, by `(slot_start, arrived_at)`; early or late bookings count as walk-ins from their arrival time. (3) After 3 consecutive priority calls, the oldest waiting non-priority entry is called. (4) Called entries never move. Hunters see position and number ahead, never other names.
- Fully let or removal cancels bookings through the existing `closeSpaceTypeDemand`; cancelling a session cancels its bookings (reason `maintainer`). Requests without `session_id` keep the old accept, decline and counter flow; those actions on a booking answer 409 `SESSION_BOOKING`.
- E-mail (`N-33`): booked, reminder 3 h before, session cancelled, no-show. A hunter cancelling reuses `N-07`.
- `jobs/viewing-maintenance.ts` every 15 min: reminders (`UPDATE ... WHERE reminder_sent_at IS NULL RETURNING`) and no-show sweep (never arrived by slot end plus grace). Idempotent.

### 3.2 Vacancy alerts

1. Pass holders create up to 5 alerts. Edit, pause and delete need no pass.
2. `jobs/dispatch-vacancy-alerts.ts` (every 5 min, `SKIP LOCKED`) takes unprocessed signals, ignores any older than 6 h, and re-reads live state (space type live and vacant, building published, active maintainer).
3. SQL match: area, or bounding box then haversine (as search does), category, and fixed rent in range (a unit without fixed rent never matches a rent-limited alert).
4. Subscribers: account active and not erased, not a maintainer of the building, in `activePassUserIds`. Lapsed pass: skipped, alert kept, nothing replayed after renewal.
5. Limits: one mail per alert and space type per 24 h; one digest per user per run (up to 10 units); at most 3 alert e-mails per user per Nairobi day.
6. Writes `notifications` N-30 (ids and public names only) and log rows in one transaction; `deliver-notifications` sends. `deliver.ts` re-checks the pass and abandons with `pass_inactive` if it lapsed meanwhile (lag at most 2 h).
7. Footer link `/alerts/unsubscribe?alert=<id>&token=<hmac>`; the page calls `POST /alerts/unsubscribe`. A `List-Unsubscribe` header waits until the mailer supports custom headers.

### 3.3 Reviews

- Eligible: logged in, not a maintainer, account 24 h old, holds an `accepted` viewing of any space type of the building whose agreed time has passed (not a `no_show` queue entry), within 90 days. Max 3 review writes per user per day.
- `PUT /buildings/:id/reviews` upserts; edits set `edited_at` ("edited" shown); hidden reviews cannot be edited. Delete withdraws; the author may post again later (same row).
- Aggregate: mean to one decimal, count, distribution. Search cards carry `rating {average, count}`, `average` null under 3 reviews. One grouped read per page of ids, no cache table, no rating sort (keyset unchanged).
- Abuse: any logged-in user, including the lister, reports through the existing `reports` queue. Admin hides or restores with a mandatory reason, an `audit_log` row and `N-31` to the author, using the same helpers as the moderation module (`writeAudit`, `notifyEach`); the endpoints live in `reviews` so `moderation/*` stays untouched.
- Author shown as the first word of `display_name`; erased accounts are already anonymised. Not built: lister replies, review photos.

### 3.4 Featured and banners

- **Featured building**: area equals the building's area (422 `PLACEMENT_AREA_MISMATCH`); building published with an active maintainer, checked at activation (409 `BUILDING_NOT_PUBLISHED`) and on every display. It keeps its real verification indicators. **Featured provider**: area in `provider_areas`; no Verified indicator.
- **Search** page 1 (no cursor) gains `featured: BuildingCard[]` (`label:'featured'`), at most 3. Candidates: active placements whose area equals the search `areaId` (with a radius or no area: the building's own area), and the building must match every search filter (run through `buildSearchQuery` plus `b.id = ANY(?)`). Pick: fewest impressions today, then id. `items`, `total`, order and cursors are computed exactly as today and not de-duplicated server side; the UI hides from `items` ids already in `featured`.
- **Services page**: each provider gets `featured` and `label`; featured first within a category, rotated daily by `md5(id || date)`; with `areaId` only that area's placements count. Unfeatured providers (the free listing) are unlabelled. The query moves from `CURRENT_DATE` to the Nairobi date.
- **Banners**: `GET /ads/banners` returns one banner or null: active campaigns of the slot and language (`any` matches) with fewest impressions today. `home_top` above the search form; `search_inline` once per page after card 3, never as a card; `building_detail` below the unit list. Campaigns in one slot rotate (no exclusivity).
- **Eligible** = `status='active' AND nairobi_today BETWEEN starts_on AND ends_on`; the nightly job only tidies status.
- **Metrics**: impressions on serve; banner click via `GET /ads/banners/:id/click` (302 to the stored https URL, `no-store`, `Referrer-Policy: no-referrer`, `rel="sponsored"`); featured click and provider phone tap via `POST /ads/events`. All `INSERT ... ON CONFLICT ... DO UPDATE SET n = n + 1`. The moderate IP rate limit caps inflation.
- **Admin**: campaigns, placements, providers (CRUD does not exist yet), slots and prices, pause or end with mandatory reason (FR-ADV-007), report and CSV (FR-ADV-009). `jobs/expire-ads.ts` daily 00:10: ends expired rows, `N-32` to Admins 7 days before an end (`notifyAdminsOnce`). Image upload mirrors `uploadPhoto` (type vs magic bytes, Cloudinary signed upload, public `files` row).

## 4. API contract

Envelope and `api-v: v1` as today. S = session, P = `requirePass`, M = maintainer of the building or Admin, A = admin.

| Method and path | Who | Body or query | Result and errors |
|---|---|---|---|
| POST `/buildings/:id/viewing-sessions` | S M | `startsAt, endsAt, slotMinutes?, capacityPerSlot?` | 201. 400 `VIEWING_TIME_IN_PAST`; 409 `SESSION_OVERLAP`, `BUILDING_UNAVAILABLE`; 404 `BUILDING_NOT_FOUND` |
| GET `/buildings/:id/viewing-sessions` | S P (M exempt) | `from, to` | open sessions |
| PATCH `/viewing-sessions/:id` | S M | `endsAt?, capacityPerSlot?` | 409 `SESSION_STARTED` |
| POST `/viewing-sessions/:id/cancel` | S M | `reason?` | 409 `SESSION_CLOSED` |
| PUT `/buildings/:id/viewing-settings` | S M | `priorityForBookings` | audited |
| GET `/viewing-sessions/:id/slots` | S P | | `[{startsAt, remaining}]` |
| POST `/viewing-sessions/:id/bookings` | S P | `spaceTypeId, slotStart` | 201 booking and position. 403 `PASS_REQUIRED`, `OWN_BUILDING`, `BOOKING_SUSPENDED`; 409 `SLOT_FULL`, `ALREADY_BOOKED`, `BOOKING_LIMIT`, `SESSION_CLOSED`, `SPACE_TYPE_FULLY_LET`, `BUILDING_UNAVAILABLE`; 404 `SESSION_NOT_FOUND` |
| POST `/viewings/:id/cancel` | S | existing | works for bookings |
| GET `/viewings/:id/queue-position` | S client | | `{status, position, ahead, priority}`; 404 `VIEWING_NOT_FOUND` |
| GET `/viewing-sessions/:id/queue` | S M | | entries, class, position |
| POST `/viewing-sessions/:id/walk-ins` | S M | `label, spaceTypeId?` | 201; 409 `SESSION_CLOSED` |
| POST `/viewing-sessions/:id/call-next` | S M | | entry; 409 `QUEUE_EMPTY` |
| POST `/viewing-queue-entries/:id/{arrive,call,complete,no-show,cancel}` | S M | | 409 `QUEUE_ENTRY_STATE`; 404 `QUEUE_ENTRY_NOT_FOUND` |
| POST `/alerts` | S P | criteria | 201; 403 `PASS_REQUIRED`; 409 `ALERT_LIMIT` |
| GET `/alerts`; PATCH, DELETE `/alerts/:id` | S owner | `isActive?, criteria?` | 404 `ALERT_NOT_FOUND`; delete is soft |
| POST `/alerts/unsubscribe` | public | `alertId, token` | idempotent 200; 400 `UNSUBSCRIBE_TOKEN_INVALID`; strict rate limit |
| GET `/buildings/:id/reviews` | public | `cursor, limit` | `{summary, items, nextCursor}`, published only |
| GET `/buildings/:id/reviews/eligibility` | S | | `{canReview, reason}`: `NO_COMPLETED_VIEWING`, `OWN_BUILDING`, `ACCOUNT_TOO_NEW`, `REVIEW_HIDDEN` |
| PUT `/buildings/:id/reviews` | S | `rating, body?` | 201 or 200; 403 `REVIEW_NOT_ELIGIBLE`, `OWN_BUILDING`; 409 `REVIEW_HIDDEN`; 429 |
| DELETE `/buildings/:id/reviews/mine` | S | | 404 `REVIEW_NOT_FOUND` |
| POST `/reviews/:id/reports` | S | `reason, comment?` | 201 or 200 `duplicate:true`; 403 `OWN_REVIEW`; 404 `REVIEW_NOT_FOUND` |
| GET `/admin/reviews` | A | `status, reported, cursor` | ordered by open reports |
| POST `/admin/reviews/:id/{hide,restore}` | A | `reason` | 400 `REASON_REQUIRED`; 409 `REVIEW_STATE` |
| GET `/ads/banners` | public | `slot, language` | `{banner:{id,label:'sponsored',image,width,height,alt}\|null}`; 400 `UNKNOWN_SLOT` |
| GET `/ads/banners/:id/click` | public | | 302; 404 `AD_NOT_FOUND` |
| POST `/ads/events` | public | `kind click\|phone_tap, type featured_building\|featured_provider, id` | 204; 404 |
| GET `/search/buildings`, GET `/services` | public | existing | add `featured[]`, `rating`; `featured`, `label` |
| `/admin/ads/{campaigns,placements,providers}` list, POST, PATCH `/:id` | A | `status, area, from, to` | 409 `AD_NOT_EDITABLE`; 400 `AD_INCOMPLETE` |
| POST `/admin/ads/{campaigns,placements,providers}/:id/{activate,pause,resume,end}` | A | `reason` (pause, end) | 400 `REASON_REQUIRED`; 409 `PLACEMENT_OVERLAP`, `BUILDING_NOT_PUBLISHED`; 422 `PLACEMENT_AREA_MISMATCH` |
| GET, PATCH `/admin/ads/slots` | A | `listPriceKes, isActive` | |
| POST `/admin/ads/images` | A | raw image | 415, 413 |
| GET `/admin/ads/report[.csv]` | A | `type, id?, from, to` | zeros when no activity |

Every admin write goes to `audit_log`.

## 5. Work packages and file ownership

Each package writes only its own files; every file shared with another design belongs to the last, serial package.

| WP | Owns | After |
|---|---|---|
| B0 | migration 050, `lib/engagement-events.ts`, `modules/notifications/templates-engagement.ts` (all N-30..33 text, en and sw) | none |
| B1 queue | migration 051, `modules/viewing-queue/**`, `modules/viewings/{routes,service,schemas}.ts`, `jobs/viewing-maintenance.ts` | B0 |
| B2 alerts | migration 052, `modules/alerts/**`, `jobs/dispatch-vacancy-alerts.ts` | B0 |
| B3 reviews | migration 053, `modules/reviews/**`, `modules/reports/**` | B0 |
| B4 ads | migration 054, `seeds/09_banner_slots.ts`, `modules/ads/**`, `jobs/expire-ads.ts` | B0 |
| B5 integration | `v1/index.ts`, `rate-limit-routes.ts`, `scripts/run-integration-tests.ts`, `.envExample`, `deploy/crontab.example`, `notifications/{templates,deliver}.ts`, `search/{service,schemas}.ts`, `public-pages/service.ts`, `db/schema-guards.integration.ts`, `CLAUDE.md`, `backend/README.md`, `DATABASE_DESIGN.md`, `SRS-v0.3.md` | B0-B4, pass, search-gating and payments designs |
| U1 | `frontend/src/components/viewing/**`, `pages/ViewingsPage.tsx`, `pages/lister/ViewingSessionsPage.tsx`, `api/viewing-queue.ts`, `types/viewing-queue.ts`, `i18n/viewing-queue.ts` | B1 contract |
| U2 | `components/alerts/**`, `pages/AlertsPage.tsx`, `pages/AlertUnsubscribePage.tsx`, `api/alerts.ts`, `types/alerts.ts`, `i18n/alerts.ts` | B2 contract |
| U3 | `components/reviews/**`, `pages/admin/ReviewModerationPage.tsx`, `api/reviews.ts`, `types/review.ts`, `i18n/reviews.ts` | B3 contract |
| U4 | `components/ads/**`, `pages/admin/ads/**`, `api/ads.ts`, `types/ads.ts`, `i18n/ads.ts` | B4 contract |
| U5 | `App.tsx`, `routes/**`, `i18n/messages.ts`, `pages/{Home,Search,BuildingDetail,UnitDetail,Services,Account}Page.tsx`, `components/search/BuildingCard.tsx`, `components/layout/**` | U1-U4 |

B1 to B4 run in parallel after B0. Each hands B5 a wiring note (router export, rate-limit rows, test files, env keys, cron line). The enquiry-removal and assisted-search designs call `requestViewing`, never edit `viewings/*`.

## 6. Test strategy

- **Unit**: `orderQueue` (priority, grace, late booking, streak, id tiebreak); alert matcher (radius edge, rent bounds, no fixed rent); unsubscribe HMAC; review eligibility; rotation picker; label mapping.
- **Integration** (throwaway DB, files added to `run-integration-tests.ts`): two bookings racing for the last slot give one 409; session cancel and fully-let cancel bookings; walk-in plus booking order end to end; trigger writes one signal on 0 to n and none on n to m or a confirm; dispatch honours cooldown, daily cap, lapsed pass, stale signal, unsubscribe; review uniqueness, eligibility from a real viewing, hide and restore audit, report arc; **search invariance**: `items`, `total`, `nextCursor` identical with and without placements across all pages and sorts; featured never leaks for a non-matching filter, unpublished building or expired period; metrics upsert atomic under concurrency, no user column; migration round-trip and unindexed-FK guard.
- Mail uses the injected fake sender (keys stay blank); Cloudinary uses `fake-cloudinary.ts`.
- **UI** (Vitest): every state in section 7 renders; ad components refuse to render without a label.

## 7. UI surfaces

- **Building page (hunter)**: "Book a viewing" (pass lock when gating is on), session list, slot picker (full slots disabled), confirmation, queue card (position, ahead, priority yes or no), cancel. States: no sessions, loading, slot taken meanwhile, booking suspended. **My viewings**: requests and bookings, today's queue position.
- **Lister, Viewing sessions**: create, edit, cancel; priority toggle with "landlord agreed" note; live queue (waiting, called, viewed, no-show); add walk-in, arrive, call next, complete. States: empty, not started, ended.
- **Alerts**: list; form (area or map radius, rent range, category); pause, delete; pass lock; limit reached. **Unsubscribe**: confirming, done, invalid link.
- **Reviews**: stars and count on cards and building page (average hidden under 3 reviews); distribution; list with load more; write or edit form, or why not eligible; report dialog; admin queue with hide and restore dialogs.
- **Ads**: `Featured` strip above search page 1; `Featured` mark on provider cards; `Sponsored` banners at home top, after card 3, building page, collapsing when empty or the image fails. Admin: campaigns, placements, providers, slots and prices, report with CSV; image upload preview, "missing image or link" blocker, expiring-soon badge.

## 8. Open questions for the owner

1. Reviews: completed viewings only (recommended) or any logged-in hunter, shown as "unverified" and left out of the average?
2. Priority: within 15 min of the slot, a walk-in after every 3 priority calls (recommended). Another split?
3. Who ticks "landlord agrees": agents and Admin after the landlord's consent, kept outside the system (recommended)?
4. Banners: rotate evenly when two share a slot (recommended) or one advertiser per slot?
5. Free featured period: 3 months from launch, set per placement through `free_until` (recommended).
6. Must a featured building be Verified? Recommended: no.
7. Alert limits: 5 alerts, 3 e-mails a day, 24 h cooldown per unit (recommended).
8. Is "impression = served" acceptable for advertiser reports, or do you need viewport counts?
