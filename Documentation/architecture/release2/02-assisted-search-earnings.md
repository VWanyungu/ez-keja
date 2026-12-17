# Release 2, area 02: assisted search, earnings ledger, weekly verification visits

Status: design, 2026-12-17. **Reconciled with designs 01, 03 and 04: `00-reconciliation.md` wins wherever it differs from this file** (the notification check is widened once by the foundation, WP0 shared edits are done by the foundation, N-30..N-49 are this area's, assisted-search routes are gated per prefix by `requireAssistedSearchEnabled()`). Backend paths are under `backend/v1/`. Conventions follow `DATABASE_DESIGN.md` (uuid v7 via `app_uuidv7()`, `timestamptz`, text + CHECK for sets, RESTRICT FKs, every FK indexed, `writeAudit` for money and staff actions, no `.del()`). Money is integer KES. Depends on the PaymentsPort of design 01, now published in `modules/payments/port.ts`: the registration call is `registerPurpose('assisted_search', { onSucceeded })` (in `payment-handler.ts`, exposed as `registerAssistedSearchPurpose()`) and the read is `getPaymentsPort().getCharge(chargeId) -> { id, status, failureCode, mpesaReceipt } | null`. Tests install an in-memory fake with `setPaymentsPort`.

## 1. Design decisions

| # | Decision | Why |
|---|---|---|
| D1 | Assisted search has its own module and tables; it does **not** reuse `viewing_requests`. | Viewings there need a `space_type_id` and maintainer accept, and `POST /space-types/:id/viewings` is pass-gated. Unlisted units have no space type. What is reused: `notifyEach` + N-07 (kind `assisted`) to tell a listed building's maintainers, the `withTx` / lock patterns, the job pattern. |
| D2 | Agreed requirements and refund terms are an **append-only agreement row** written in the same transaction that creates the charge. | BRD risk "refund disputes". After acceptance the requirement columns on the search are frozen by trigger. Changing them means cancel and start again. |
| D3 | Terms are versioned rows (`assisted_search_terms`, amounts + en/sw text). The hunter must send the `termsId` they were shown. | Price and refund can change later without rewriting history. |
| D4 | Agent pay (KES 600) accrues when Admin closes the search (`completed`, or `refunded` after a nothing-found claim), never when the agent claims it. | An agent cannot earn by declaring "nothing found". |
| D5 | One **earnings ledger**: append-only signed entries, reversal = a negative row pointing at the original. Payouts are a separate recorded table. Balance = entries - non-voided payouts. | Record-only, auditable, no payment rails. |
| D6 | Entries are created inline in the owning transaction (visit, search close, tip confirm) through one function, `recordEarning`. Building-approval earnings come from an idempotent job that scans approved building cases, so `verification/service.ts` is not touched. | Fewer cross-module edits; unique `(kind, source_id)` makes it safe to repeat. |
| D7 | A **visit is a bulk vacancy confirmation**: it calls the existing `lockLiveSpaceTypes` + `applyVacantCount` for every live space type of the building, with new `availability_events.source = 'agent_visit'`. | Freshness (7 days), `last_confirmed_at`, reminders and the public "May be outdated" label work unchanged. `reminders.ts` is not modified. |
| D8 | Visit time = server `now()`; the photo is uploaded first as a restricted file (server upload time is the stamp) and must be <= 60 min old when attached. No client time, no location is accepted, read or stored. | "Time-stamped, no geotag" decision. Spot checks cover the trust gap. |
| D9 | Caretaker report = a record plus an immediate count change (as maintainers can already do); the reward needs an agent's "genuine" confirmation and a recorded landlord consent for the building. | BR8 and the BRD reward rules; the landlord is told by e-mail. |
| D10 | Capacity: per-agent open-search cap and weekly minutes cap, plus intake refused (before payment) when total open searches reach total capacity. | BRD capacity + "track time per search"; never take money for work nobody can do. |
| D11 | Feature flag `ASSISTED_SEARCH_ENABLED` (default off) until legal advice on the Estate Agents Act (Cap. 533). | BRD precondition. All endpoints answer 404 `FEATURE_DISABLED` when off. |

## 2. Data model (migrations in order)

All tables: `id uuid PK app_uuidv7()`, `created_at` (and `updated_at` + `set_updated_at` trigger where mutable). FKs RESTRICT, each indexed. Names `ix_`, `ux_`, `ck_` as in section 3.1 of the design.

**20261219120040_assisted_earnings_foundation**: (the notification check is NOT touched here: widened once by `20261219080029`) extend `ck_avail_source` with `agent_visit`, `caretaker_report`; create `assisted_agents` (`user_id` unique FK auth_users, `is_active`, `max_open smallint`, `weekly_minutes_cap int`; only users with `agent_type='agent'`, checked by service). Seed file `seeds/09_release2_money_settings.ts` (insert-if-missing): `earn_visit_kes` 50, `earn_building_kes` 100, `earn_assisted_kes` 600, `earn_tip_kes` 100, `visit_photo_max_age_minutes` 60, `visit_reminder_after_days` 5, `spot_check_percent` 10, `tip_cooldown_days` 7, `assisted_dispute_days` 3, `assisted_default_max_open` 3, `assisted_default_weekly_minutes` 480.

**20261219120041_assisted_searches**

| Table | Columns (beyond id/timestamps) | Constraints / indexes |
|---|---|---|
| `assisted_search_terms` (append-only) | `version` text, `price_kes`, `refund_kes`, `max_viewings`, `window_days`, `body_en`, `body_sw`, `effective_at`, `published_by` | `ux_terms_version`; `refund_kes < price_kes`; amounts > 0 |
| `assisted_searches` | `client_id`, `status`, `area_id`, `budget_kes`, `space_category_id`, `move_in_date date`, `notes` (<=1000), `agent_id`, `assigned_at`, `due_at` (= assigned_at + window), `started_at`, `outcome` (`found`/`nothing_found`), `outcome_summary`, `outcome_at`, `closed_at`, `refund_kes`, `refund_id uuid`, `refunded_at`, `disputed_at`, `dispute_reason`, `cancel_reason`, `cancelled_by` | status in (`draft`,`awaiting_payment`,`paid`,`assigned`,`searching`,`viewings_arranged`,`refund_pending`,`completed`,`refunded`,`cancelled`); `ck_as_assigned` (`agent_id` and `assigned_at` set for every status from `assigned` on, except a `cancelled` row that was never assigned); `ux_as_one_open_per_client` (client) WHERE status NOT IN (`completed`,`refunded`,`cancelled`); `ix_as_queue` (status, created_at); `ix_as_agent_open` (agent_id) WHERE open |
| `assisted_search_agreements` (append-only, 1:1) | `search_id` unique, `terms_id`, `client_id`, `lang`, `area_id`, `area_name`, `budget_kes`, `space_category_id`, `move_in_date`, `notes`, `price_kes`, `refund_kes`, `retained_kes` (= price - refund), `max_viewings`, `window_days`, `accepted_at` | frozen snapshot used in disputes |
| `assisted_search_charges` | `charge_id uuid` unique, `search_id`, `applied_at` (null = orphan) | `ix_asc_search`; a late success on a cancelled search leaves `applied_at` null and alerts Admin |

Trigger `forbid_requirement_change`: `area_id, budget_kes, space_category_id, move_in_date, notes, client_id` immutable once status <> `draft`. A guard trigger allows only the transitions in section 3.

**20261219120042_assisted_search_work**

| Table | Columns | Constraints |
|---|---|---|
| `assisted_search_candidates` | `search_id`, `kind` (`listed`/`unlisted`), `space_type_id` (listed), `title`, `address_text`, `rent_kes`, `description`, `landlord_name`, `landlord_phone` (agent/admin only, never returned to the hunter), `agent_checked_at`, `agent_checked_note`, `shared_at`, `landlord_permission` (`not_asked`/`granted`/`refused`), `permission_file_id` (restricted), `promoted_building_id` | `ck_cand_kind` (listed => space_type_id; unlisted => title, address, rent); `ck_cand_shared` (unlisted => `agent_checked_at` before `shared_at`: the agent sees the unit before the hunter does or a viewing is arranged); `ck_cand_promote` (promoted => permission `granted` and file set); unique `(search_id, space_type_id)` |
| `assisted_search_viewings` | `search_id`, `candidate_id`, `scheduled_for`, `status` (`scheduled`/`done`/`no_show`/`cancelled_by_hunter`/`cancelled_by_agent`), `arranged_by` | count of non-`cancelled_by_agent` rows <= `max_viewings` enforced in the service under the search row lock; `ix_asv_search` |
| `assisted_search_time_entries` | `search_id`, `agent_id`, `worked_on date`, `minutes` (1..600), `note` | `ix_aste_agent_day` |

**20261219120043_earnings**

| Table | Columns | Constraints |
|---|---|---|
| `earning_entries` (append-only) | `user_id`, `kind` (`weekly_verification`, `building_approved`, `assisted_search`, `caretaker_vacancy_report`, `adjustment`), `amount_kes` (signed, <> 0), `source_type`, `source_id`, `building_id`, `reversal_of` (self-FK), `note`, `created_by` (null = system) | `ux_ee_source` (kind, source_id) WHERE reversal_of IS NULL AND kind <> `adjustment` (idempotency); `ux_ee_reversal_of` unique (one reversal); `ck_ee_sign`: kind = `adjustment` OR ((reversal_of IS NULL) = (amount_kes > 0)); adjustment needs `note`; `ix_ee_user_time` (user_id, created_at DESC) |
| `earning_payouts` | `user_id`, `amount_kes` > 0, `msisdn` (E164, copied from `profiles.phone` by the server), `mpesa_receipt` (unique), `paid_at` (M-Pesa time), `period_from`, `period_to`, `note`, `recorded_by`, `voided_at`, `voided_by`, `void_reason` | `ck_ep_void` all three or none; void = a second recorded decision, no delete; `ix_ep_user_time` |

Balance SQL is a view `earning_balances_v` (per user: earned, reversed, paid, balance).

**20261219120044_visits**

| Table | Columns | Constraints |
|---|---|---|
| `building_visits` | `building_id`, `agent_id`, `kind` (`weekly`/`spot_check`), `visited_at` (default now(), server only), `visit_week date` (generated: Monday of the Nairobi week; fall back to a service-set value if PG refuses the expression), `photo_file_id` (restricted file, unique), `note`, `confirmed_types`, `changed_types`, `status` (`recorded`/`rejected`), `rejected_by/at/reason`, `spot_result` (`ok`/`failed`), `spot_by/at/note` | `ux_visit_week` (building_id, visit_week) WHERE kind=`weekly` AND status=`recorded`; `ck_visit_reject` (status `rejected` => by/at/reason); `ix_visit_building_time` (building_id, visited_at DESC); `ix_visit_agent_time` |
| `agent_building_assignments` | `building_id`, `agent_id`, `assigned_by`, `ended_at` | `ux_aba_active` (building_id) WHERE ended_at IS NULL (reminders and coverage only; any agent may record a visit and gets paid for it) |

**20261219120045_caretaker_rewards**

| Table | Columns | Constraints |
|---|---|---|
| `building_reward_consents` | `building_id`, `agreed_at`, `recorded_by` (agent), `evidence_file_id` (restricted, optional), `revoked_at/by` | `ux_brc_active` (building_id) WHERE revoked_at IS NULL |
| `caretaker_vacancy_reports` | `space_type_id`, `building_id`, `reporter_id`, `old_count`, `new_count`, `note`, `reward_eligible` (old = 0, new > 0, no rewarded report for the space type within `tip_cooldown_days`), `status` (`submitted`/`confirmed`/`rejected`), `decided_by`, `decided_at`, `decision_note`, `landlord_notified_at` | `ck_cvr_decided`; `ix_cvr_queue` (created_at) WHERE status=`submitted`; `ix_cvr_reporter` |

**20261219120046_money_guards**: append-only triggers (`forbid_mutation`) on `assisted_search_terms`, `assisted_search_agreements`, `earning_entries`; requirement-freeze and status-transition triggers on `assisted_searches`; update `schema-guards.integration.ts` expectations (append-only list; no new unindexed FKs).

## 3. State machine (`assisted_searches.status`)

Every transition is one `UPDATE ... WHERE id AND status IN (expected)`; zero rows = 409 `ASSISTED_STATE_CHANGED`. Rows that move money lock the search `FOR UPDATE` first.

| From | To | By | Effect |
|---|---|---|---|
| draft | awaiting_payment | hunter (`accept-and-pay`) | agreement row + `createCharge(purpose 'assisted_search', amountKes = terms price, referenceId = searchId)` + `assisted_search_charges` row |
| awaiting_payment | paid | `onSucceeded` (payments trx) | set `paid`; N-30 hunter, N-36 admins. Orphan (search no longer awaiting) => `applied_at` null + N-36 `orphan_payment` |
| awaiting_payment | cancelled | hunter, or housekeeping job after 2 h with no pending charge | |
| paid | assigned | Admin `assign` | capacity checked; `assigned_at`, `due_at`; N-31 hunter, N-35 agent |
| assigned | searching | agent `start` | `started_at` |
| searching | viewings_arranged | first viewing scheduled (automatic) | |
| searching, viewings_arranged | completed | agent `outcome=found` (needs >= 1 shared candidate) | `recordEarning(assisted_search, 600)`; N-33 |
| searching, viewings_arranged | refund_pending | agent `outcome=nothing_found` (summary >= 20 chars, >= 1 time entry) | N-36 admins |
| refund_pending | refunded | Admin `refund` (default KES 1,000; KES 500 kept) | `payments.refund`; `refund_id`; agent pay 600 recorded; N-33 |
| refund_pending | searching | Admin `reject-outcome` | N-35 agent |
| completed | refunded | Admin `refund` after hunter `dispute` (within 3 days) | agent pay stays |
| paid, assigned | cancelled | hunter or Admin; full KES 1,500 refund | `payments.refund`; no agent pay |
| searching, viewings_arranged | cancelled | Admin only; Admin chooses refund | agent pay if work was done (Admin ticks) |

Reassignment keeps the state. Capacity rule at assign (and at intake): open searches of the agent < `max_open` and minutes logged this Nairobi week < `weekly_minutes_cap`; Admin may override with a reason (audited). Intake rule at `accept-and-pay`: open searches + unassigned paid < sum of active agents' `max_open`, else 409 `ASSISTED_AT_CAPACITY` before any charge.

## 4. API contract

Envelope, `api-v: v1` header and error shape as today. `agent` = role `agent` with `agent_type='agent'`; `caretaker` = role `agent`, type `caretaker` (new `requireAgentType` helper). Not pass-gated. Not-yours rows answer 404, like viewings.

**Hunter (role client)**

| Method, path | Body / result | Errors |
|---|---|---|
| GET `/assisted-searches/terms` | current terms | |
| POST `/assisted-searches` | `areaId, budgetKes, spaceCategoryId, moveInDate, notes?` -> draft | 400 `VALIDATION`; 409 `ASSISTED_OPEN_SEARCH_EXISTS` |
| PATCH `/assisted-searches/:id` | same fields, draft only | 409 `ASSISTED_NOT_EDITABLE` |
| POST `/assisted-searches/:id/accept-and-pay` | `termsId, acceptRefundTerms: true, msisdn` -> 202 `{ status, chargeId, chargeStatus }`; retry creates a new charge when the last is failed/expired | 400 `TERMS_NOT_ACCEPTED`; 409 `TERMS_OUTDATED`, `ASSISTED_AT_CAPACITY`, `PAYMENT_IN_PROGRESS`, `ASSISTED_STATE_CHANGED`; 503 `PAYMENTS_UNAVAILABLE` |
| GET `/assisted-searches`, `/assisted-searches/:id` | detail: status, agreement, agent display name, candidates (`azkejaVerified` true/false; unlisted only once shared), viewings, refund, `chargeStatus` | 404 `ASSISTED_NOT_FOUND` |
| POST `/assisted-searches/:id/cancel` | `reason` | 409 `CANCEL_NOT_ALLOWED` (after work started) |
| POST `/assisted-searches/:id/viewings/:vid/cancel` | | 409 `VIEWING_NOT_CANCELLABLE` |
| POST `/assisted-searches/:id/dispute` | `reason` (completed, <= 3 days) | 409 `DISPUTE_WINDOW_CLOSED` |

**Agent**

| Method, path | Notes | Errors |
|---|---|---|
| GET `/agent/assisted-searches[?status]`, `/:id`, GET `/agent/assisted-capacity` | detail shows the agreement and hunter name, e-mail and profile phone while open | |
| POST `/agent/assisted-searches/:id/start` | | 409 `ASSISTED_STATE_CHANGED` |
| POST `.../candidates` | `{kind:'listed', spaceTypeId}` or unlisted fields | 404 `SPACE_TYPE_NOT_FOUND` |
| POST `.../candidates/:cid/checked`; `/share` | agent saw the unit; then show it to the hunter | 409 `CANDIDATE_NOT_CHECKED` |
| POST `.../candidates/:cid/landlord-permission`; `/promote` | `{status, fileId?}`; `{buildingId}` | 409 `LANDLORD_PERMISSION_MISSING` |
| POST `.../viewings`; PATCH `.../viewings/:vid` | `{candidateId, scheduledFor}`; `{status|scheduledFor}` | 409 `VIEWING_LIMIT_REACHED`, `VIEWING_WINDOW_PASSED`, `CANDIDATE_NOT_CHECKED`; 400 `TIME_IN_PAST` |
| POST `.../time` | `{minutes, workedOn, note?}` | |
| POST `.../outcome` | `{outcome, summary}` | 409 `OUTCOME_NEEDS_CANDIDATE`, `OUTCOME_NEEDS_TIME_LOG` |

**Admin (`/admin`, role admin; every write is audited)**

| Method, path | Notes | Errors |
|---|---|---|
| GET `/admin/assisted-searches[?status,unassigned,overdue]`, `/:id`; GET `/report` | full record incl. agreement, charge, refund; counts, revenue, refunds, minutes per search | |
| POST `/:id/assign` `{agentId, overrideReason?}` | | 409 `AGENT_AT_CAPACITY`, `AGENT_NOT_ENABLED` |
| POST `/:id/refund` `{amountKes, reason}` | calls `payments.refund`, one per search | 409 `REFUND_NOT_ALLOWED`, `REFUND_ALREADY_RECORDED`; 400 `REFUND_EXCEEDS_CHARGE` |
| POST `/:id/reject-outcome`, `/:id/cancel` | | |
| GET/PUT `/admin/assisted-agents/:userId`; GET/POST `/admin/assisted-search-terms` | capacity; publish a version | |
| GET `/admin/earnings/summary?from&to`, `/users/:userId`, `/report.csv` | per user and kind: earned, reversed, paid, balance | |
| POST `/admin/earnings/payouts` `{userId, amountKes, mpesaReceipt, paidAt, periodFrom?, periodTo?}` | msisdn taken from the profile | 409 `PAYOUT_EXCEEDS_BALANCE`, `RECEIPT_ALREADY_RECORDED`; 400 `PAYEE_HAS_NO_PHONE` |
| POST `/admin/earnings/payouts/:id/void`, `/entries/:id/reverse`, `/adjustments` | reason required | 409 `ALREADY_REVERSED`, `ALREADY_VOIDED` |
| GET `/admin/visits/coverage`, `/spot-check-sample`; POST `/admin/visits/:id/reject`, `/:id/spot-check`; PUT `/admin/buildings/:id/visit-agent` | coverage = last visit and days since per building, % visited in 7 days; reject or failed spot check reverses the KES 50 | 409 `VISIT_ALREADY_REJECTED` |
| GET `/admin/vacancy-reports`; POST `/admin/buildings/:id/reward-consent/revoke` | | |

**Earnings, visits, tips (agent / caretaker)**

| Method, path | Notes | Errors |
|---|---|---|
| GET `/me/earnings?from&to&cursor` | balance, entries, payouts (own only) | |
| POST `/visits/photos` (raw body, jpg/png <= `MAX_UPLOAD_BYTES`, default 8 MB, rate group `uploads`; built on the exported `uploadEvidence`) | `{fileId, uploadedAt}` | 400 `UNSUPPORTED_TYPE` |
| POST `/buildings/:buildingId/visits` | `{photoFileId, counts:[{spaceTypeId, vacantCount}], note?}` for **every** live space type -> 201 `{visit, earnedKes, changes}` | 400 `VISIT_COUNTS_INCOMPLETE`, `VISIT_PHOTO_INVALID` (not yours, used, older than 60 min); 409 `VISIT_ALREADY_RECORDED_THIS_WEEK`, `BUILDING_NOT_PUBLISHED` |
| GET `/agent/visits/due`, `/agent/visits` | assigned buildings with `due`/`overdue` | |
| POST `/caretaker/vacancy-reports` `{spaceTypeId, vacantCount, note?}`; GET mine | applies the count (source `caretaker_report`) and records the report | 403 `NOT_A_MAINTAINER` |
| GET `/agent/vacancy-reports?status=submitted`; POST `/:id/decide` `{genuine, note?}` | genuine + eligible => KES 100 entry for the caretaker, landlord e-mailed | 409 `LANDLORD_REWARD_CONSENT_MISSING`, `REPORT_ALREADY_DECIDED` |
| POST `/agent/buildings/:id/reward-consent` | `{agreedAt, evidenceFileId?}` | |

## 5. Visit flow (C) and ledger hooks (B)

1. Agent uploads the photo (restricted file). 2. `POST /buildings/:id/visits`: `withTx`: `lockBuildingRow`, `lockLiveSpaceTypes` (design lock order), reject if counts are not exactly the live set, `applyVacantCount` per type (source `agent_visit`; a count of 0 correctly closes demand), insert the visit, `recordEarning(weekly_verification, 50, source=visit)`, `writeAudit` only on staff actions. 3. The 7-day label, public freshness and BR-010 reminders follow from `last_confirmed_at` with no change. 4. `jobs/visit-reminders.ts` (daily 08:15, one combined N-41 per agent via the `payload->>'dedupeKey'` pattern) lists assigned buildings with no recorded visit for `visit_reminder_after_days`; Admin coverage lists unassigned ones.

Ledger sources: visit (50), `jobs/accrue-building-earnings.ts` (every 15 min: `verification_cases` with `subject_type='building'`, `status='approved'`, payee = `submitted_by` if that user is an agent, KES 100 once; a later revoke raises a flag in the report, reversal is manual), search close (600), confirmed tip (100). `recordEarning(trx, {userId, kind, amountKes, sourceType, sourceId, buildingId?})` is `ON CONFLICT DO NOTHING` on `ux_ee_source`, so retries never double-pay; rates are read from `settings` at creation and stored on the row. Reversal inserts `-amount` with `reversal_of`; payouts take an advisory lock per user and refuse above the balance.

## 6. E-mail templates (all e-mail + in-app list; en and sw in `notifications/templates.ts`; payload ids and names only)

| Code | Recipient | Kinds |
|---|---|---|
| N-30 | hunter | `paid` (requirements, refund terms, "an agent will be assigned") , `payment_expired` |
| N-31 | hunter | `assigned` (agent name, search window end) |
| N-32 | hunter | `candidate_shared` (states "Azkeja-verified" or "Not Azkeja-verified"), `viewing_scheduled`, `viewing_changed` |
| N-33 | hunter | `completed`, `nothing_found` (KES 1,000 back, KES 500 kept), `refunded`, `cancelled` |
| N-35 | agent | `assigned`, `reassigned`, `outcome_rejected` |
| N-36 | admins | `paid_unassigned`, `unassigned_24h`, `refund_pending`, `dispute`, `orphan_payment`, `overdue` |
| N-40 | agent / caretaker | `earning`, `reversal`, `payout_recorded` |
| N-41 | agent | `visits_due` (combined) |
| N-43 | caretaker | `report_confirmed`, `report_rejected` |
| N-44 | landlord (building lister) | `reward_recorded` (caretaker rewarded KES 100 for a confirmed vacancy) |
| N-07 (reused) | building maintainers | kind `assisted_viewing` |

`jobs/assisted-housekeeping.ts` (hourly): cancel stale `awaiting_payment`, `notifyAdminsOnce` for unassigned over 24 h and overdue searches.

## 7. Work packages and file ownership

Order: the foundation (done), then **one agent, P2, does WP-A, WP-B, WP-C and WP-N** (backend), **F2 does FE-A, FE-B, FE-C** (frontend; FE0 is done by the foundation), then the docs pass (WP-Z). A package never edits a file another one owns.

| WP | Owns (create or edit) |
|---|---|
| **WP0 split** | **Foundation (done):** `lib/feature-flags.ts`, the four stub `routes.ts`, `v1/index.ts`, `rate-limit-routes.ts`, `lib/notify.ts` constants, `.envExample`, `deploy/crontab.example`, `scripts/run-integration-tests.ts`, `db/schema-guards.integration.ts` (the append-only tables are pre-registered). **P2:** migrations 120040 to 120046; `seeds/09_release2_money_settings.ts`; `lib/earnings.ts` (`recordEarning`, `reverseEntry`, balance); `lib/agent-guard.ts`. `modules/files/visit-photo.ts` and the `insertFile` export are dropped (files belong to the storage package): the photo upload is `modules/visits/photo.ts` over the exported `uploadEvidence` |
| **WP-A assisted search** | `modules/assisted-search/*` (routes, schemas, service, `payment-handler.ts`, `capacity.ts`, tests); `jobs/assisted-housekeeping.ts` |
| **WP-B earnings** | `modules/earnings/*`; `jobs/accrue-building-earnings.ts` |
| **WP-C visits and tips** | `modules/visits/*` (incl. `photo.ts`, the photo upload on top of the exported `uploadEvidence` from `modules/files/service.ts`, which the storage package keeps stable); `modules/vacancy-reports/*`; `jobs/visit-reminders.ts` |
| **WP-N notifications** | `notifications/templates-assisted.ts` and a new test file next to it (templates for the table in section 6; `templates.ts` is closed). Erasure: this area must fill `modules/assisted-search/privacy.ts` (open searches, earnings and payout retention, candidate landlord phones, vacancy reports); the original design did not cover it |
| **FE0 frontend foundation (done)** | `routes/index.tsx` (all routes lazy, guards `AgentRoute`/`AdminRoute`), placeholder pages at the exact paths below, `api/query-keys.ts` blocks, `i18n/messages.ts` registration. Nav links are added by F5 |
| **FE-A** | `pages/AssistedSearchPage.tsx`, `AssistedSearchDetailPage.tsx`, `AssistedSearchAgentQueuePage.tsx`, `AssistedSearchAgentWorkspacePage.tsx`, `pages/admin/AssistedSearchQueuePage.tsx`, `AssistedSearchAdminDetailPage.tsx`, `AssistedSearchSettingsPage.tsx` (routes in `00-reconciliation.md` section 6); the old glob was `pages/AssistedSearch*.tsx`, `components/assisted-search/*`, `api/assisted-search.ts`, `hooks/queries/use-assisted-search.ts`, `types/assisted-search.ts`, `i18n/assisted-search.ts` |
| **FE-B** | `pages/EarningsPage.tsx`, `pages/admin/EarningsSummaryPage.tsx`, `pages/admin/EarningsPersonPage.tsx`, `components/earnings/*`, `api/earnings.ts`, `hooks/queries/use-earnings.ts`, `i18n/earnings.ts` |
| **FE-C** | `pages/VisitsDuePage.tsx`, `VisitsRecordPage.tsx`, `VisitsReportReviewPage.tsx`, `VisitsRewardConsentPage.tsx`, `pages/CaretakerReportsPage.tsx`, `pages/admin/VisitsCoveragePage.tsx`, `components/visits/*`, `api/visits.ts`, `hooks/queries/use-visits.ts`, `i18n/visits.ts` |
| **WP-Z docs** | `DATABASE_DESIGN.md` section 5 additions, `backend/README.md` jobs table and settings, SRS BR notes |

## 8. UI surfaces (states only)

- **Hunter**: "Get help finding a home" intake form (area, budget, unit type, move-in date, notes) -> terms screen (price, what is included, up to 3 viewings in 7 days, unlisted-units warning, KES 1,000 refund / KES 500 kept, checkbox) -> M-Pesa number + waiting (polling `chargeStatus`; pending, failed with retry, expired) -> search page by status with timeline, agent name, candidate cards (badge "Azkeja-verified" / "Not Azkeja-verified"), viewings list with cancel, outcome banner (found / nothing found and refund line / refunded), cancel and dispute buttons. States: empty, at capacity (before payment), disabled.
- **Agent**: my searches queue with capacity meter (open, minutes this week); search workspace (requirements, candidates, "I have seen this unit", share, permission and promote, viewings 0/3 with window end, time log, outcome form); earnings page; due-visits list (due, overdue); visit form (photo capture, one row per space type to confirm count, submit, shows KES 50 earned); caretaker: report-vacancy form and report history; agent: report review queue and reward-consent form.
- **Admin**: assisted-search queue (tabs: unassigned, active, refund pending, disputed, orphan payments) and detail with agreement, assign dialog with capacity, refund dialog; agent capacity settings; terms editor; earnings summary (period filter, CSV), person ledger with record payout, void, reverse, adjust; visit coverage table, photo review, spot-check sample, reject.

## 9. Test strategy

- **Unit** (`*.test.ts`, fake clients, no mail): transition table, capacity maths, week-start (Nairobi), reversal sign rules, template rendering en and sw, refund amounts, agent-guard.
- **Integration** (throwaway DB; PaymentsPort replaced by an in-memory fake that can succeed, fail, expire and succeed twice): happy path draft to completed with ledger 600; nothing-found to refunded (1,000 refund, 600 accrued); `onSucceeded` exactly once and orphan late payment; two concurrent assigns and two concurrent viewing bookings (limit 3 holds); agreement immutable (UPDATE rejected); visit confirms every space type, writes `agent_visit` events, ages the label back to fresh, rejects incomplete counts, a second visit in the week, an old or foreign photo; reject visit reverses 50; building-approval job is idempotent; payout over balance, duplicate receipt, void; tip cooldown and missing consent; role and ownership 403/404 checks; `schema-guards` and `delete-policy` still pass; migration round trip.
- **Frontend**: component tests for terms gate, payment states and capacity states; no real M-Pesa or Cloudinary anywhere (fake clients).

## 10. Open questions for the owner (recommended default)

1. Cancellation by the hunter before an agent starts: full KES 1,500 back? Default yes; after start, none.
2. Does the 7-day window start at assignment or payment? Default assignment (the hunter sees the end date).
3. Does the agent's KES 600 stay when a completed search is refunded after a dispute? Default yes (Admin can reverse).
4. Who earns the KES 100 per approved building? Default the agent who submitted the building's case.
5. Hunter contact: agent sees the hunter's e-mail and phone while the search is open? Default yes, hidden afterwards.
6. Spot checks: Admin samples 10% of visits a month. Who performs the physical check? Default the founder or admin.
7. Keep `ASSISTED_SEARCH_ENABLED` off until Estate Agents Act advice arrives? Default yes.

## 11. Implementation notes (Agent P2)

Branch `feature/release2-assisted-search`. Migrations `20261219120040` to `20261219120046`, seed `09_release2_money_settings.ts`, modules `assisted-search`, `earnings`, `visits`, `vacancy-reports`, libs `earnings.ts` and `agent-guard.ts`, templates in `notifications/templates-assisted.ts`, jobs `assisted-housekeeping`, `accrue-building-earnings`, `visit-reminders`. Everything assisted-search sits behind `ASSISTED_SEARCH_ENABLED` (default off, 404 `FEATURE_DISABLED`, applied per path prefix inside the router). Earnings, visits and vacancy reports are not gated.

**Owner decisions applied.** Full refund (KES 1,500) when the hunter cancels while `paid` or `assigned`; none once the agent starts (Admin can cancel with any refund). The 7-day window starts at the first assignment and is not extended by a reassignment. The agent's KES 600 stays when a completed search is refunded after a dispute. KES 100 per approved building goes to the agent who submitted the case. Spot check: Admin samples 10% (`spot_check_percent`). No geotagging: visit photos carry the server's `created_at` only; the body parser refuses `lat`, `lng`, `location`, `visitedAt` and any other unknown field.

**Deviations from the design.**
- `building_visits.kind` was dropped: the spot-check outcome lives in `spot_result`, `spot_by`, `spot_at`, `spot_note`; a rejection in `status`, `rejected_*`.
- `assisted_search_agreements.terms_id` has no foreign key. It is a snapshot, and a table that is the target of a foreign key cannot be refused by the append-only `TRUNCATE` trigger (Postgres errors first), which the T2 schema guard requires of `assisted_search_terms`.
- `building_reward_consents` has no `revoke_reason`; the revoke is audited.
- A draft search can be cancelled by the hunter (no refund needed). Admin cancel also covers `draft` and `awaiting_payment`.
- Photo upload errors come from `validateUpload` (415 `UNSUPPORTED_MEDIA_TYPE`) for consistency with the files module, not 400 `UNSUPPORTED_TYPE`.
- Extra `kind` values: N-35 `unassigned`, `search_cancelled`, `viewing_cancelled`; N-40 `adjustment`. The weekly KES 50 earning is deliberately not e-mailed.
- A rejected caretaker report does not revert the count it applied; the maintainers correct it.
- Rejecting a visit, or failing its spot check, reverses the KES 50 and frees the week; the counts it applied stay.
- `assisted_agents` rows are created by Admin (`PUT /admin/assisted-agents/:userId`, defaults from settings `assisted_default_max_open` 3 and `assisted_default_weekly_minutes` 480).

**Erasure policy (reconciliation section 10, item 1).** `assisted-search/privacy.ts`. Refuse (409) while the person has an open search as hunter (`ASSISTED_SEARCH_OPEN`), open searches as the assigned agent (`ASSISTED_AGENT_HAS_OPEN_SEARCHES`) or an earnings balance above zero (`EARNINGS_BALANCE_OWED`); refusing beats moving money inside an erasure. Keep as financial and contract records (7 years, matching P1): searches, the agreement snapshot (append-only, including the requirement notes), charges, earning entries, payouts, audit rows. Blank: search `notes` and `dispute_reason`, every candidate `landlord_name` and `landlord_phone` of the person's searches, the agent's time-entry, visit and vacancy-report notes. Mask payout `msisdn` to `erased`. Switch off `assisted_agents` and end building assignments. Visit photos are restricted files the core erasure already queues for purge. Landlord contacts are also cleared when any search closes. The export section `assistedSearch` lists the person's own rows only, never the other party's.

**For the integrator and other areas.**
1. `AvailabilityEventSource` in `availability/service.ts` is typed `'maintainer' | 'admin' | 'follow_up' | 'bulk_confirm'`; migration 120040 widens the DB check to `agent_visit` and `caretaker_report`, and visits and vacancy-reports cast to that type. Please widen the union.
2. DATA-LOSS HAZARD in `modules/files/purge.ts` (P4): it purges restricted files older than 24 hours that no table references. It does not know `building_visits.photo_file_id`, `building_reward_consents.evidence_file_id` or `assisted_search_candidates.permission_file_id`, so it would lose visit photos and evidence (and the RESTRICT foreign key would then fail after the storage purge). P4 must add NOT EXISTS checks for those three columns.
3. The jobs `assisted-housekeeping` (and anything using `getPaymentsPort()`) need the real payments port installed in the cron process. Without it, stale-payment cancellation is skipped and reported as `skippedPaymentsUnavailable`.
4. `crontab.example` (closed file) needs: `assisted-housekeeping` every 15 minutes, `accrue-building-earnings` hourly, `visit-reminders` daily 08:15.
5. The test fake `createFakePayments()` writes real `payment_charges` and `payment_refunds` rows (provider `fake`) because `assisted_searches.refund_id` is a real foreign key to `payment_refunds`.
6. `/me/earnings` is for role `agent` (agents and caretakers); `/agent/visits*` and `POST /buildings/:id/visits` are for agent type `agent`; `/caretaker/vacancy-reports` is for agent type `caretaker`.
7. Not covered by an automated test: the raw-body `POST /visits/photos` upload (it goes through P4's `uploadEvidence`, which needs a storage client).
