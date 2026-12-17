# Release 2 design 03: engagement and advertising

**Reconciled with designs 01, 02 and 04 on 2026-12-17: `00-reconciliation.md` wins wherever it differs from this file.** Scope: BR6 viewing queue, BR12 vacancy alerts, BR11 reviews, BR13 featured placement, BR14 banners. Design only, nothing built. Advertising is no longer on hold (owner, 2026-12-17): WP-B5 removes that line from `CLAUDE.md` and `backend/README.md`. Ad sales, invoicing and payment stay OFFLINE (BR-026): the system records campaigns, periods, agreed prices and delivery counts only.

## 0. Needs from other designs

- `lib/entitlement.ts` (done by the foundation; there is no `lib/pass.ts` and no `requirePass()` middleware): `hasActivePass(userId, conn?, env?)` (true for everyone while `PASS_REQUIRED` is off, for Admins and Azkeja agents), `activePassUserIds(ids, conn?, env?): Promise<Set<string>>` (one query, for the alert job) and `requireEntitlement(userId, feature, { buildingId })` (401 for a guest, 403 `PASS_REQUIRED` otherwise; a maintainer of `buildingId` passes). Handlers call `requireEntitlement(req.auth?.user.id ?? null, 'viewing', { buildingId })`; routers still take it as an injectable dep for tests.
- The pass is checked when a hunter books or creates an alert, and when an alert is sent. Never at the viewing itself: a pass that lapses after booking does not cancel it.
- Event codes **renumbered** (N-30..N-36 belong to the assisted-search design): `N-50` vacancy alert, `N-51` review notice, `N-52` ads ending (Admins), `N-53` viewing booking and queue notices; N-54 to N-69 spare. `ck_notif_event` is widened once by the foundation migration `20261219080029`; this design has no notification migration (its old migration 050 is deleted). Templates live in `notifications/templates-engagement.ts`.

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

Migrations: `20261219150051_viewing_queue`, `...052_vacancy_alerts`, `...053_building_reviews`, `...054_featured_and_banners` (each with a working `down`).

### 2.1 Viewing queue (051)

| Table | Columns and rules |
|---|---|
| `buildings` (alter) | `viewing_priority_agreed boolean default false`, `viewing_priority_agreed_at timestamptz`. |
| `viewing_sessions` | `building_id`, `starts_at`, `ends_at` (max 8 h, after start), `slot_minutes` 5..120 (15), `capacity_per_slot` 1..10 (2), `priority_enabled`, `status` open/cancelled, `cancelled_at`, `created_by`. Index `(building_id, starts_at) WHERE status='open'`. |
| `viewing_requests` (alter) | `session_id` FK (partial index), `reminder_sent_at`. `requested_for` = slot start. |
| `viewing_queue_entries` | `session_id`, `kind` booking/walk_in, `viewing_request_id` (unique, nullable), `walk_in_label` 1..40 chars (a first name or "Hunter 3", never a phone), `space_type_id` nullable, `status` waiting/called/viewed/no_show/cancelled, `arrived_at`, `called_at`, `finished_at`, `recorded_by`. Check: booking has request and no label; walk_in has label and `arrived_at`. |
| `settings` (seed `seeds/10_engagement_settings.ts`) | `viewing_arrival_grace_min` 15, `viewing_noshow_limit` 3, `viewing_noshow_block_days` 14, `viewing_max_upcoming` 3, `viewing_priority_streak` 3. |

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
| `banner_slots` (alter, seed `seeds/11_banner_slots.ts`) | `list_price_kes`. Slots `home_top` 5,000, `search_inline` 3,500, `building_detail` 2,500. |
| `ad_daily_metrics` (alter) | `placement_id` FK; subject arc over campaign, provider, placement; `ux_adm_placement_day`. Still no user column (BR-024). |
| `settings` (seed `10_engagement_settings.ts`) | `featured_price_building_kes` 1500, `featured_price_provider_kes` 1000, `featured_free_months` 3 (admin form default), `featured_max_per_search` 3, `review_min_for_average` 3. |

## 3. Behaviour

### 3.1 Viewing queue

- Maintainers or Admin create sessions; hunters pick a slot and one space type. Capacity is checked under `FOR UPDATE` on the session row (`SLOT_FULL`).
- Booking rules: not your own building; space type vacant and building published (existing `assertOpenForContact`); one booking per session; at most 3 upcoming; cutoff 1 h before; at most 30 days ahead; blocked 14 days after 3 no-shows in 30 days.
- Arrival is marked by the maintainer (no geotagging, no self check-in). Walk-ins are created already arrived.
- `orderQueue(entries, now, priorityEnabled, streak)`: (1) priority off: by `arrived_at`. (2) priority on: bookings arriving from 15 min before their slot to 15 min after it go first, by `(slot_start, arrived_at)`; early or late bookings count as walk-ins from their arrival time. (3) After 3 consecutive priority calls, the oldest waiting non-priority entry is called. (4) Called entries never move. Hunters see position and number ahead, never other names.
- Fully let or removal cancels bookings through the existing `closeSpaceTypeDemand`; cancelling a session cancels its bookings (reason `maintainer`). Requests without `session_id` keep the old accept, decline and counter flow; those actions on a booking answer 409 `SESSION_BOOKING`.
- E-mail (`N-53`): booked, reminder 3 h before, session cancelled, no-show. A hunter cancelling reuses `N-07`.
- `jobs/viewing-maintenance.ts` every 15 min: reminders (`UPDATE ... WHERE reminder_sent_at IS NULL RETURNING`) and no-show sweep (never arrived by slot end plus grace). Idempotent.

### 3.2 Vacancy alerts

1. Pass holders create up to 5 alerts. Edit, pause and delete need no pass.
2. `jobs/dispatch-vacancy-alerts.ts` (every 5 min, `SKIP LOCKED`) takes unprocessed signals, ignores any older than 6 h, and re-reads live state (space type live and vacant, building published, active maintainer).
3. SQL match: area, or bounding box then haversine (as search does), category, and fixed rent in range (a unit without fixed rent never matches a rent-limited alert).
4. Subscribers: account active and not erased, not a maintainer of the building, in `activePassUserIds`. Lapsed pass: skipped, alert kept, nothing replayed after renewal.
5. Limits: one mail per alert and space type per 24 h; one digest per user per run (up to 10 units); at most 3 alert e-mails per user per Nairobi day.
6. Writes `notifications` N-50 (ids and public names only) and log rows in one transaction; `deliver-notifications` sends. `deliver.ts` re-checks the pass and abandons with `pass_inactive` if it lapsed meanwhile (lag at most 2 h).
7. Footer link `/alerts/unsubscribe?alert=<id>&token=<hmac>`; the page calls `POST /alerts/unsubscribe`. A `List-Unsubscribe` header waits until the mailer supports custom headers.

### 3.3 Reviews

- Eligible: logged in, not a maintainer, account 24 h old, holds an `accepted` viewing of any space type of the building whose agreed time has passed (not a `no_show` queue entry), within 90 days. Max 3 review writes per user per day.
- `PUT /buildings/:id/reviews` upserts; edits set `edited_at` ("edited" shown); hidden reviews cannot be edited. Delete withdraws; the author may post again later (same row).
- Aggregate: mean to one decimal, count, distribution. Search cards carry `rating {average, count}`, `average` null under 3 reviews. One grouped read per page of ids, no cache table, no rating sort (keyset unchanged).
- Abuse: any logged-in user, including the lister, reports through the existing `reports` queue. Admin hides or restores with a mandatory reason, an `audit_log` row and `N-51` to the author, using the same helpers as the moderation module (`writeAudit`, `notifyEach`); the endpoints live in `reviews` so `moderation/*` stays untouched.
- Author shown as the first word of `display_name`; erased accounts are already anonymised. Not built: lister replies, review photos.

### 3.4 Featured and banners

- **Featured building**: area equals the building's area (422 `PLACEMENT_AREA_MISMATCH`); building published with an active maintainer, checked at activation (409 `BUILDING_NOT_PUBLISHED`) and on every display. It keeps its real verification indicators. **Featured provider**: area in `provider_areas`; no Verified indicator.
- **Search** page 1 (no cursor) gains `featured: BuildingCard[]` (`label:'featured'`), at most 3. Candidates: active placements whose area equals the search `areaId` (with a radius or no area: the building's own area), and the building must match every search filter (run through `buildSearchQuery` plus `b.id = ANY(?)`). Pick: fewest impressions today, then id. `items`, `total`, order and cursors are computed exactly as today and not de-duplicated server side; the UI hides from `items` ids already in `featured`.
- **Services page**: each provider gets `featured` and `label`; featured first within a category, rotated daily by `md5(id || date)`; with `areaId` only that area's placements count. Unfeatured providers (the free listing) are unlabelled. The query moves from `CURRENT_DATE` to the Nairobi date.
- **Banners**: `GET /ads/banners` returns one banner or null: active campaigns of the slot and language (`any` matches) with fewest impressions today. `home_top` above the search form; `search_inline` once per page after card 3, never as a card; `building_detail` below the unit list. Campaigns in one slot rotate (no exclusivity).
- **Eligible** = `status='active' AND nairobi_today BETWEEN starts_on AND ends_on`; the nightly job only tidies status.
- **Metrics**: impressions on serve; banner click via `GET /ads/banners/:id/click` (302 to the stored https URL, `no-store`, `Referrer-Policy: no-referrer`, `rel="sponsored"`); featured click and provider phone tap via `POST /ads/events`. All `INSERT ... ON CONFLICT ... DO UPDATE SET n = n + 1`. The moderate IP rate limit caps inflation.
- **Admin**: campaigns, placements, providers (CRUD does not exist yet), slots and prices, pause or end with mandatory reason (FR-ADV-007), report and CSV (FR-ADV-009). `jobs/expire-ads.ts` daily 00:10: ends expired rows, `N-52` to Admins 7 days before an end (`notifyAdminsOnce`). Image upload mirrors `uploadPhoto` (type vs magic bytes, Cloudinary signed upload, public `files` row).

## 4. API contract

Envelope and `api-v: v1` as today. S = session, P = `requireEntitlement(userId, feature, { buildingId })` (feature `viewing` for bookings and slots, so a maintainer of that building is exempt), M = maintainer of the building or Admin, A = admin.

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
| B0 | `lib/engagement-events.ts`, `modules/notifications/templates-engagement.ts` (N-50..53 text, en and sw; the file exists as a stub). Migration 050 is gone. | none |
| B1 queue | migration 051, `modules/viewing-queue/**`, `modules/viewings/**` (routes, service, schemas, **the pass gate** `requireEntitlement(..., 'viewing')` on `POST /space-types/:id/viewings` and `accept-counter`, and the off, free and pass mode tests in `engagement.integration.ts`; design 01's WP5 is empty), `jobs/viewing-maintenance.ts` | B0 |
| B2 alerts | migration 052, `modules/alerts/**`, `jobs/dispatch-vacancy-alerts.ts` | B0 |
| B3 reviews | migration 053, `modules/reviews/**`, `modules/reports/**` | B0 |
| B4 ads | migration 054, `seeds/09_banner_slots.ts`, `modules/ads/**`, `jobs/expire-ads.ts` | B0 |
| B5 integration | **Done by the foundation:** `v1/index.ts`, `rate-limit-routes.ts`, `scripts/run-integration-tests.ts`, `.envExample`, `deploy/crontab.example`, `templates.ts` merging, `db/schema-guards.integration.ts`, the removal of the "advertising on hold" line. **P3 keeps:** `notifications/deliver.ts` (the `pass_inactive` re-check). **Phase B (applied by P1, owner of these files, from P3's wiring note):** `search/{service,schemas}.ts` and `public-pages/service.ts` (`featured[]`, `rating`, services ordering and labels). **Docs pass:** `backend/README.md`, `DATABASE_DESIGN.md`, `SRS-v0.3.md` | B0-B4, pass, search-gating and payments designs |
| U1 (agent F3) | `frontend/src/components/viewing/**`, `pages/ViewingsPage.tsx`, `pages/lister/ViewingSessionsPage.tsx`, `api/viewing-queue.ts`, `types/viewing-queue.ts`, `i18n/viewing-queue.ts` | B1 contract |
| U2 | `components/alerts/**`, `pages/AlertsPage.tsx`, `pages/AlertUnsubscribePage.tsx`, `api/alerts.ts`, `types/alerts.ts`, `i18n/alerts.ts` | B2 contract |
| U3 | `components/reviews/**`, `pages/admin/ReviewModerationPage.tsx`, `api/reviews.ts`, `types/review.ts`, `i18n/reviews.ts` | B3 contract |
| U4 | `components/ads/**`, `pages/admin/ads/**`, `api/ads.ts`, `types/ads.ts`, `i18n/ads.ts` | B4 contract |
| U5 (agent F5) | `App.tsx`, `pages/{Home,Search,BuildingDetail,UnitDetail,Services,Account}Page.tsx`, `components/search/BuildingCard.tsx`, `components/layout/**`, nav links. `routes/**` and `i18n/messages.ts` are done by the foundation; F5 also does design 01's WP7 and design 04's embed lines in these same files | U1-U4, backend phase B |

B1 to B4 are one agent (P3). The foundation already registered the router exports, rate-limit rows, env names and cron lines; P3 hands phase B only the search and public-pages wiring note (call site, function, props). The enquiry-removal and assisted-search designs call `requestViewing`, never edit `viewings/*`.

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

---

## 9. Implementation notes (Agent P3, branch `feature/release2-engagement`)

Everything in sections 2 to 4 is built, with the differences below. Migrations `20261219150051` to `20261219150054` apply and round-trip (down four, up four) on a private database. Seeds: `10_engagement_settings.ts`, `11_banner_slots.ts`. Templates N-50 to N-53 are in `templates-engagement.ts` (N-52 also names a `provider` subject).

### 9.1 Phase B wiring note (for the integrator and for P1, who own search, public pages and the frontend)

None of the files below were edited by P3. These are the calls to add.

1. **Search, page 1 only** (`modules/search`): call `pickFeaturedBuildings({ areaId, matchBuildings })` from `modules/ads/featured.ts` when there is no cursor. `areaId` is the search area, or `null` for a radius search or no area. `matchBuildings(ids)` is P1's own search run with an extra `b.id = ANY(ids)` and every filter of the request; it returns the cards of the ids that match. The function adds `label: 'featured'`, keeps at most `featured_max_per_search` (3), picks the fewest impressions today and counts an impression for each card returned. Put the result in the response as `featured: BuildingCard[]`. Do not touch `items`, `total`, order or cursors. **A featured card must be built exactly like an ordinary card for the same viewer**: for a free viewer once `PASS_REQUIRED` is on it carries no vacancy data, so a featured placement is never a way round the pass. P1 re-runs its search-invariance and no-leak tests after wiring. (A search integration test for invariance exists in `ads.integration.ts`; it only proves the functions do not change search.)
2. **Ratings on cards**: one call per page of ids, `ratingSummaries(buildingIds)` from `modules/reviews/summary.ts`. It returns a `Map<buildingId, { average, count }>`; a building with no reviews is absent, use `?? { average: null, count: 0 }`. `average` is `null` under `review_min_for_average` (3) reviews. One grouped read, no cache table, no rating sort. The public building page can use `ratingDistribution(buildingId)` (average, count, distribution 1 to 5) or `GET /buildings/:id/reviews`, which carries the same summary.
3. **Services page** (`modules/public-pages/service.ts`, `listPublicServices`): after the providers are read, call `applyFeaturedProviders(providers, { areaId, categoryOf })`. It returns the same providers with `featured` and `label` (`'featured'` or `null`), featured first inside each category (the categories keep the order the caller put them in), rotated daily by `md5(id || nairobi date)`, with an impression counted for each featured provider shown. With `areaId` only that area's placements count. Replace `CURRENT_DATE` in that query by the Nairobi date (`(now() AT TIME ZONE 'Africa/Nairobi')::date`) as the design says.
4. **Banners**: the frontend calls `GET /ads/banners?slot=home_top|search_inline|building_detail&language=en|sw`; no server wiring. `search_inline` is placed once per page after card 3 by the frontend, never as a card.
5. **Click tracking**: the frontend sends `POST /ads/events` `{kind: 'click' | 'phone_tap', type: 'featured_building' | 'featured_provider', id}` when a featured card is opened or a featured provider's phone button is used. Banner clicks go through `GET /ads/banners/:id/click` (a plain link with `rel="sponsored"`).
6. `engagementPrivacyHook` is already in `PRIVACY_HOOKS`, the three cron lines already exist, and `v1/index.ts` already mounts the four routers. No closed file needs a change from P3.

### 9.2 What differs from the design, and decisions taken

- **Viewing queue.** `requestViewing` and `accept-counter` call `requireEntitlement(userId, 'viewing', { buildingId })` (maintainers pass). A booking is a `viewing_requests` row made `accepted` at once (`session_id` set) with a waiting queue entry. It cannot be accepted, countered or declined (409 `SESSION_BOOKING`), only cancelled. Queue state is derived on read: a waiting booking whose request is no longer `accepted` (for example `closeSpaceTypeDemand` cancelled it) counts as cancelled, so that module needed no change. Defaults sit in `settings`: grace 15 min, priority streak 3, no-show limit 3 in 14 days for a block, 3 upcoming bookings, reminder 3 h before. Booking closes 60 min before the slot and opens up to 30 days ahead. A walk-in may be added while the session is open and before it ends plus the grace; `call` needs the person to have arrived; walk-in labels reject phone-like and e-mail-like text. `jobs/viewing-maintenance.ts` sends the reminder once and marks no-shows, both idempotent.
- **Alerts.** Creating and resuming need the `vacancies` entitlement (edit, pause, delete never do). Delete is a soft delete. The unsubscribe token is a stateless `HMAC-SHA256(auth secret, 'alert:' + id)`. Dispatch writes one N-50 digest per user per run (up to 10 units) with its log rows in one transaction; the 3-per-Nairobi-day cap counts N-50 notifications. `notifications/deliver.ts` re-checks the pass at delivery and abandons with `pass_inactive`.
- **Reviews.** Posting is not pass-gated. Eligibility reasons are returned in the order `OWN_BUILDING`, `REVIEW_HIDDEN`, `ACCOUNT_TOO_NEW`, `NO_COMPLETED_VIEWING`. An author already published keeps editing after 90 days; a new or re-posted review needs a viewing inside 90 days. The 3-per-day limit counts `review.save` audit rows (429 `REVIEW_RATE_LIMIT`). Hiding a review closes its open reports as `actioned`. A report on a review shows up in `/admin/reports` with `target.type: 'review'` and the review text; `modules/reports` was extended for that (reasons, `review_id`). Review report reasons: `abusive, fake, personal_info, inaccurate, suspicious`.
- **Ads.** `/admin/ads/*` lists are capped (default 100, max 200, newest first), not keyset-paged. A bad status change is 409 `AD_STATE` (the design only names `AD_NOT_EDITABLE`). An active row may only change its end date, notes, billing text and prices (a renewal is an audited `endsOn` change); pause, end and renewal values are in the audit row, billing text is not. A placement is refused on overlap with another active or paused placement of the same subject and area. Eligibility is `status = 'active'` and the Nairobi date inside the window; `jobs/expire-ads.ts` ends expired rows (`status_reason = 'expired'`, system audit row) and sends N-52 to the Admins seven days ahead, once per row and end date.
- **Impressions.** Counted when served (owner decision). Banner serve, featured pick and featured provider order each add one.
- **Provider areas are add-only.** `PATCH /admin/ads/providers/:id` can add `areaIds` but not remove them: the delete policy forbids a new `DELETE` in application code, and `provider_areas` has no status column. To stop serving an area, end the provider or its placement. A later migration could add `removed_at`.
- `service_providers` had no admin CRUD before; `GET/POST/PATCH /admin/ads/providers` and the four actions are new.

### 9.3 Erasure and export policy (reconciliation section 10)

`engagementPrivacyHook` in `modules/alerts/privacy.ts`:

| Data | On erasure |
|---|---|
| Vacancy alerts | Switched off, soft-deleted, and every criterion cleared (area, point, radius, rent, currency, category). The unsubscribe token is stateless, so nothing remains. |
| Upcoming booked viewing slots | Cancelled (reason `client`) so the slot and queue place are freed. Past requests stay (protected table), already anonymised through the profile. |
| Reviews | Kept as published, with rating and text. The author is already shown as the first word of the anonymised display name ("Deleted"). Averages therefore do not move; an Admin can still hide a review that names a third party. |
| Walk-in queue labels | Not linked to any account (a first name typed by the maintainer), so there is nothing to erase. They hold no phone number or e-mail (rejected on input). |
| Banner and featured metrics | Contain no user or IP column (BR-024); nothing to erase. |

The export section `engagement` lists the person's alerts, reviews and booked viewings with their queue status.

### 9.4 Assumptions

- The owner's accepted defaults are used as written (completed viewing required, not pass-gated; agents and Admin only for "landlord agrees"; banners rotate; 3 free months set per placement; featured building need not be verified; 5 alerts, 3 e-mails a day, 24 h cooldown; served impressions).
- Both "agreed time passed" and "within 90 days" for reviews use `COALESCE(counter_for, requested_for)`.
- `accepted` plus no `no_show` queue entry is enough to count as a completed viewing; nothing marks a viewing "attended" outside the queue, so a hunter who viewed outside a session and was never marked is still eligible once the agreed time passes.
- The alert matcher compares rent against `space_types.rent_amount` in the alert's currency; an alert without a currency matches any rent.

### 9.5 Not done

- Frontend (section 7) and the phase B wiring in 9.1.
- Lister replies and review photos (out of scope in 3.3).
- Viewport-based impression counts (open question 8: served counts used).
- Removing a provider area (see 9.2).
- Lister-facing screens for the queue and alert unsubscribe pages: API only.
