# Release 2, part 1: payments core and entitlement (House Hunter Pass)

Status: design, nothing implemented. **Reconciled with designs 02 to 04 on 2026-12-17: `00-reconciliation.md` wins wherever it differs from this file** (notification check widened once by the foundation, `lib/entitlement.ts`, migrations 090030 and 090031 and all WP0 edits done by the foundation, viewings gate owned by the engagement package). Scope: M-Pesa payments module, `PaymentsPort`, the pass, server-side gating, search rework, UI surfaces, work packages. Conventions follow `DATABASE_DESIGN.md` (uuid v7 via `app_uuidv7()`, `timestamptz`, `text` + named `CHECK`, `writeAudit`, append-only triggers, `ON DELETE RESTRICT`). One deliberate deviation: money is `integer` whole KES, not `numeric(14,2)`, because Daraja accepts whole shillings only and the contract says integers.

## 1. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | Callback is a hint plus a receipt carrier; a charge becomes `succeeded` only if the callback says success AND an STK Query confirms (`MPESA_VERIFY_WITH_QUERY`, default 1). | Daraja callbacks are unsigned. Secret path and IP allowlist reduce noise; the query is the real authenticity check. |
| D2 | Lost callback: STK Query settles the charge (receipt stays null until the callback or a statement fills it). | Query returns no receipt number. |
| D3 | Idempotency is a compare-and-swap `UPDATE ... WHERE status IN ('pending','expired') RETURNING`; `onSucceeded` runs only when the row came back, in that transaction. Unique indexes on `checkout_request_id` and `mpesa_receipt`. | Replays, double delivery and two processes all collapse to "0 rows, no-op". |
| D4 | Refunds are **recorded-only**, not automated B2C. | B2C needs separate Safaricom go-live, initiator credentials and funds in the B2C account; volume is about 10 refunds a month; a bug that pays out money is worse than a manual step. The admin sends the money from the M-Pesa portal and enters the reference. `PaymentProvider` has no `payout`; adding one later changes nothing for callers. |
| D5 | Buying while a pass is active **extends**: new window starts at the current chain end, +14 days. Refused (409 `PASS_ALREADY_ACTIVE`) if more than 14 days remain. | Never strand a paid charge (two tabs, late callback); the cap stops accidental double payment. |
| D6 | Full refund of a pass charge revokes that pass row; partial refund leaves it. Failed or expired charge grants nothing and costs nothing. | Money back = access back; partial is goodwill. |
| D7 | Price and duration are `settings` rows (`pass_price_kes` 200, `pass_duration_days` 14), snapshotted into the charge amount. `PASS_REQUIRED` is an env switch read per call (default off; restart to flip, one PM2 instance). | BRD wants price tests with 30 to 50 hunters. |
| D8 | Bypass: `admin`; role `agent` with `agent_type='agent'` (Azkeja agents, they run assisted search and weekly checks); maintainers of that building, on that building's pages only. Caretakers and landlords get no global bypass. | Search is cross-building, so a per-building bypass cannot apply there. Confirm (Q1). |
| D9 | Gating omits keys (never nulls) and adds `access`. Stable 403 `PASS_REQUIRED`. | A missing key cannot leak and cannot be mistaken for "zero". |

## 2. Data model

| Table | Columns (all `id uuid pk`, `created_at`) | Constraints and indexes |
|---|---|---|
| `payment_charges` | `user_id fk`, `purpose` (`pass`,`assisted_search`), `reference_id uuid`, `amount_kes int`, `msisdn` (`+2547..`/`+2541..`), `provider` (`daraja`,`fake`), `status` (`pending`,`succeeded`,`failed`,`expired`), `merchant_request_id`, `checkout_request_id`, `mpesa_receipt`, `failure_code`, `failure_desc`, `paid_at`, `settled_at`, `callback_at`, `last_queried_at`, `query_count int`, `updated_at` | `amount_kes BETWEEN 1 AND 150000`; failed needs `failure_code`; succeeded needs `settled_at`; unique `(checkout_request_id)` and `(mpesa_receipt)` where not null; **unique `(user_id,purpose,reference_id) WHERE status='pending'`**; partial `(created_at) WHERE status='pending'` for the sweeper; `(user_id,created_at DESC,id)`; `(purpose,reference_id)` |
| `payment_events` (append-only trigger) | `charge_id fk null`, `kind` (`initiate`,`callback`,`query`,`sweep`), `checkout_request_id`, `result_code int`, `payload jsonb` (phone masked), `outcome` (`applied`,`duplicate`,`amount_mismatch`,`unknown_charge`,`rejected`,`late_success`,`verify_failed`), `source_ip inet` | `(charge_id,created_at)`, `(checkout_request_id)` |
| `payment_refunds` | `charge_id fk`, `amount_kes int`, `reason text 3..500`, `status` (`recorded`,`paid_out`), `payout_reference`, `requested_by fk`, `paid_out_by fk`, `paid_out_at` | `amount_kes>0`; paid_out needs reference; service locks the charge `FOR UPDATE` and enforces SUM(refunds) <= charge amount, charge `succeeded` |
| `v_payment_ledger` (view) | `entry_id`, `kind` (`charge`,`refund`), `charge_id`, `user_id`, `purpose`, `amount_kes` (+charge, -refund), `occurred_at` (`settled_at` / refund `created_at`) | the ledger; admin summary and reconciliation read it |
| `payment_reconciliation_runs` | `run_by fk null` (null = job), `period_from/to`, `statement_rows int`, `matched int`, `summary jsonb` (`missingInLedger`, `missingInStatement`, `amountMismatch`, `anomalies`) | append-only |
| `passes` | `user_id fk`, `charge_id fk null unique`, `source` (`payment`,`admin_grant`), `starts_at`, `expires_at`, `revoked_at`, `revoked_reason`, `revoked_by`, `granted_by` | `expires_at>starts_at`; `(source='payment') = (charge_id IS NOT NULL)`; partial `(user_id, expires_at DESC) WHERE revoked_at IS NULL` |

Other schema changes: `ck_notif_event` is widened once, to `^N-[0-9]{2}$` (N-01 to N-99), by the foundation migration `20261219080029`; this area owns N-20 to N-29 (N-20 pass receipt, N-21 pass expiring in 24 h, N-22 payment failed, N-23 refund recorded, N-24 reconciliation anomaly). The two `settings` rows are seeded by `20261219090031`. Account erasure (through the `modules/payments/privacy.ts` hook of `lib/privacy-hooks.ts`, never by editing `data-requests`): refuse while a charge is pending (409, `precheckErasure`), then revoke passes (`account_erased`), set `payment_charges.msisdn` to the literal `erased` (allowed by `ck_pc_msisdn`), keep ledger rows (tax and audit retention; period is Q4). `payment_events` is append-only, so phones are masked when an event is written; erasure never updates events.

## 3. PaymentsPort (published contract)

```ts
// backend/v1/modules/payments/port.ts
export type ChargePurpose = 'pass' | 'assisted_search';
export type ChargeStatus = 'pending' | 'succeeded' | 'failed' | 'expired';
export interface PaymentsPort {
  createCharge(i: { userId: string; purpose: ChargePurpose; amountKes: number;
                    msisdn: string; referenceId: string }): Promise<{ chargeId: string; status: 'pending' }>;
  refund(i: { chargeId: string; amountKes: number; reason: string },
         ctx?: { actorUserId: string; trx?: Knex.Transaction }): Promise<string /* refundId */>;
  getCharge(chargeId: string): Promise<{ id: string; status: ChargeStatus; failureCode: string | null; mpesaReceipt: string | null } | null>; // added by the reconciliation: assisted search shows chargeStatus
}
export interface ChargeRow { id: string; userId: string; purpose: ChargePurpose; referenceId: string;
                             amountKes: number; mpesaReceipt: string | null; paidAt: Date }
export function registerPurpose(purpose: ChargePurpose, h: {
  onSucceeded(trx: Knex.Transaction, charge: ChargeRow): Promise<void>;
  onRefunded?(trx: Knex.Transaction, charge: ChargeRow, refund: { id: string; amountKes: number; full: boolean }): Promise<void>;
}): void;
```

- The file above already exists (foundation, `port.ts`): the types, `registerPurpose` / `getPurposeHandlers`, and `setPaymentsPort` / `getPaymentsPort` (503 `PAYMENTS_UNAVAILABLE` until the payments module installs the port; tests install a fake). Handlers must be registered in every process that settles a charge: `register-purposes.ts` calls `registerPassPurpose()` (this area, `modules/passes/payment-handler.ts`) and `registerAssistedSearchPurpose()`; call `registerAllPurposes()` from the callback route, the lazy query and `jobs/settle-payments.ts`.
- `msisdn` accepts `07xx`, `01xx`, `+254..`, `254..`; normalised to `+254...`, anything else is 400 `INVALID_MSISDN`. `amountKes` must be a positive integer.
- `createCharge` inserts the `pending` row first (so a fast callback always finds it), then calls the provider. Same `(userId,purpose,referenceId)` already pending: returns the existing charge (double-click safe). Provider rejects synchronously: charge `failed` (`provider_rejected`), 502 `PAYMENT_PROVIDER_ERROR`. Network timeout: stays pending without a checkout id; sweeper fails it as `initiation_unconfirmed` after 2 minutes. Unregistered purpose: throws at call (fail closed).
- Status only moves `pending -> succeeded|failed|expired`, plus `expired -> succeeded` when real money arrives late (D3; event outcome `late_success`).
- **`onSucceeded` exactly once**: runs inside the transaction of the CAS update; if it throws, everything rolls back, the charge stays `pending` and the sweeper retries. Handlers must not call the network. `referenceId` for a pass is the buyer's `userId`; the assisted-search designer uses their request id.
- `refund`: charge must be `succeeded`; cumulative refunds <= amount; writes `payment_refunds` (`recorded`), an audit row, notification N-23, then `onRefunded`. Pass `ctx.trx` to compose inside the assisted-search transaction (BRD: KES 1,000 of 1,500 back when nothing is found). Admin HTTP calls the same function.

## 4. Payments module

Path `backend/v1/modules/payments/`. Provider interface (`provider.ts`): `initiate({chargeId, amountKes, msisdn, accountRef, description}) -> {merchantRequestId, checkoutRequestId}`, `query(checkoutRequestId) -> {state:'success'|'failed'|'processing', resultCode, resultDesc}`, `parseCallback(body) -> {checkoutRequestId, resultCode, resultDesc, receipt?, amount?, msisdn?, paidAt?} | null`. Implementations: `daraja.ts` (OAuth token cached to expiry, `stkpush/v1/processrequest`, `stkpushquery/v1/query`, password = base64(shortcode+passkey+timestamp), `AccountReference` = first 12 chars of charge id, fetch injectable like `createCloudinaryClient`) and `fake-provider.ts` (below). Chosen by `PAYMENTS_PROVIDER`; production refuses `fake` in `validate-env.ts`.

**Callback**: `POST /payments/mpesa/callback/:secret`, mounted in `app.ts` beside `/health`, outside `checkVersion` (Safaricom cannot send `api-v`). Steps: constant-time compare of `:secret` with `MPESA_CALLBACK_SECRET` (else 404); optional `MPESA_CALLBACK_IP_ALLOWLIST` check on `req.ip` (needs `TRUST_PROXY=1`); parse; always log a `payment_events` row; find the charge by `checkout_request_id` (unknown: outcome `unknown_charge`, still 200); success needs `amount == amount_kes` (else `amount_mismatch`, charge stays pending, admin notified N-24); verify by `query()` when enabled; settle in one transaction (`SELECT ... FOR UPDATE`, CAS, `onSucceeded`, audit as `system`, N-20); reply `{ResultCode:0,ResultDesc:'Accepted'}` in every non-5xx case so Safaricom does not retry a decided event. Failure results map `1032` cancelled, `1` insufficient funds, `2001` wrong PIN, `1037` timeout, else `other`.

**Fallback and expiry**: `jobs/settle-payments.ts` every minute (`run-job.sh`, flock): pending with a checkout id and `last_queried_at` older than 30 s and age over 60 s are queried; terminal result settles. Pending older than `PAYMENT_PENDING_TTL_SECONDS` (default 600) whose final query is still not terminal becomes `expired`. `GET /payments/charges/:id` also queries lazily (age over 20 s, at most once per 15 s), so the UI never depends on cron. `SKIP LOCKED` batches, safe on two instances.

**Reconciliation**: (a) daily job `reconcile-payments` checks internal invariants (succeeded without receipt older than 24 h, pass without charge, refunds over charge, pending older than TTL, `unknown_charge` events) and raises N-24 once per day via `notifyAdminsOnce`; (b) admin uploads the M-Pesa portal statement CSV (`lib/csv.ts`); rows are matched on receipt then amount and msisdn; the run stores the three mismatch lists and can backfill a missing receipt.

**Fake provider** (`fake-provider.ts`, mirrors `fake-cloudinary.ts`): returns `{ provider, pushes, complete(checkoutId, outcome), setQuery(checkoutId, state) }` where `complete` returns a Daraja-shaped callback body for tests to POST. In development (`PAYMENTS_PROVIDER` unset) a timer self-completes after 5 s by msisdn suffix: `...0000` cancelled, `...1111` insufficient funds, `...9999` never answers (exercises expiry), else success.

**Env** (all in `.envExample`, enforced by `env-example.test.ts`; required in staging/production when `PAYMENTS_PROVIDER=daraja`): `PAYMENTS_PROVIDER` (`fake`|`daraja`), `MPESA_ENV` (`sandbox`|`production`), `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_TRANSACTION_TYPE` (`CustomerPayBillOnline`|`CustomerBuyGoodsOnline`), `MPESA_PARTY_B` (till, default shortcode), `MPESA_CALLBACK_BASE_URL`, `MPESA_CALLBACK_SECRET` (32+ chars), `MPESA_CALLBACK_IP_ALLOWLIST`, `MPESA_VERIFY_WITH_QUERY`, `PAYMENT_PENDING_TTL_SECONDS`, `PASS_REQUIRED`. Staging should use the Daraja sandbox.

## 5. House Hunter Pass

- Price KES 200, 14 days from `settled_at` (the confirmation), no renewal field. Active = `revoked_at IS NULL AND starts_at <= now() < expires_at`. Extension per D5: `starts_at = greatest(settled_at, max(expires_at) of the user's non-revoked passes)`; serialised with `pg_advisory_xact_lock(hashtext('pass:'||user_id))`.
- `lib/entitlement.ts` (implemented by the foundation, see `00-reconciliation.md` 4.5): `isPassRequired`, `hasActivePassRecord` (raw data check for `GET /me/pass`), `hasActivePass` (true while the switch is off, for Admins and Azkeja agents, or with an active pass), `activePassUserIds(ids)` (one query, for jobs) and `requireEntitlement(userId, feature, { buildingId })`. It is also the entry point for jobs (alerts check it again at send time). Admin grant (`source='admin_grant'`, reason required, audited) covers support cases; admin revoke likewise.
- Suspended accounts keep the pass running (no pause, no refund). Erasure: see section 2.
- **Viewer context** (`lib/viewer.ts`), built once per request by `middlewares/viewer.ts` (after `optionalSession`/`requireSession`, sets `req.viewer`; `auth.ts` untouched):

```ts
interface Viewer { userId: string | null; loggedIn: boolean; roles: UserRole[]; isStaff: boolean;
                   passExpiresAt: Date | null; passRequired: boolean }
canSee(v, feature: 'vacancies'|'contact'|'viewing', buildingId?): Promise<boolean>  // maintainer check is one EXISTS, only when buildingId given and nothing else grants
access(v, buildingId?): Promise<Access>
requireViewerEntitlement(v, feature, buildingId?): Promise<void>  // 401 if guest, else 403 PASS_REQUIRED (the userId-based requireEntitlement lives in lib/entitlement.ts)
```

Rules: `!passRequired` grants everything (today's behaviour exactly, including BR-009 login-only phone); else staff or active pass grants all; else maintainer of `buildingId` grants all for that building; else nothing. Services receive `Viewer`, never raw `AuthContext`; unit tests build one with `makeViewer({...})`.

## 6. Gating contract

`Access = { vacancies: boolean; contact: boolean; viewing: boolean; lockedReason: null | 'login' | 'pass' }`. 403 body: `status:'error', code:'PASS_REQUIRED', data:{ requirement:'vacancies'|'contact'|'viewing', loggedIn:boolean }`. Guests get the existing 401 where login is needed. Switch off: `access` is all true, `lockedReason` null, responses identical to today plus `access`.

| Endpoint | Free viewer (switch on) | Pass or bypass viewer |
|---|---|---|
| `GET /buildings/:id/public` | Omits per space type `vacantCount`, `fullyLet`, `lastConfirmedAt`, `confirmedDaysAgo`, `outdated`; omits building `latestUpdate`, `outdated`; `contact: null`. All live space types still listed. `access` added. | Full payload as today; `contact` with `phone`. |
| `GET /space-types/:id/public` | Same omissions, `contact: null` | Full |
| `GET /search/buildings` | Section 7 | Section 7 |
| `GET /listers/:userId` | `phone: null`, `phoneRequiresLogin` replaced by `access`; name stays | Phone shown |
| `POST /buildings/:id/contact-events` | 401 guest, 403 `PASS_REQUIRED` (`contact`); no row written | 201 |
| `POST /space-types/:id/viewings`, `.../viewings/:id/accept-counter` (caller is the hunter) | 403 `PASS_REQUIRED` (`viewing`); **implemented by the engagement package (P3), which owns `modules/viewings/**`** | as today |
| `cancel`, `decline-counter`, `GET /viewings`, all lister-side transitions | not gated (releasing a slot and reading history never need a pass) | as today |
| Enquiry endpoints | removed by owner decision | |
| Vacancy alert endpoints (other designer) | create and send both call `requireEntitlement`/`hasActivePass` | |

Map, photos, amenities, nearby services and commute stay free.

## 7. Search rework

Query: new `vacantOnly` (default **true** for entitled viewers, so release 1 behaviour is unchanged) and `sort` gains `listed` (`published_at DESC`) and `name`. Defaults: entitled `updated`, free `listed`. A free viewer who sends `sort=updated` or `vacantOnly=true` gets 403 `PASS_REQUIRED` (explicit beats silently different results); `vacantOnly=false` is accepted.

Free response (`rentOnInterest` is already gone):

```json
{ "items": [{ "id":"..","name":"..","area":{},"location":{},"coverPhoto":{},
              "rent":{"ranges":[{"currencyId":"..","currencyCode":"KES","min":8000,"max":25000}]},
              "management":{},"verification":{} }],
  "nextCursor":"..", "total": 42,
  "access":{"vacancies":false,"contact":false,"viewing":false,"lockedReason":"pass"} }
```

Pass response: each item adds `hasVacancy: boolean`, `latestUpdate`, `outdated`; with `vacantOnly=true` the rent range is over vacant types (today), with `false` over all live types. The rent filter applies to the same set as the range.

SQL (`buildSearchQuery(filters, mode)` where `mode = { vacancy: boolean }`): free mode drops `s.vacant_count > 0` from the lateral, selects `count(*) AS n, min(rent_amount) AS min_rent` and **never** `max(last_confirmed_at)`; condition `u.n > 0`; order `b.published_at DESC, b.id DESC` or rent or name; cursor kinds `listed` `{t,id}` and `rent` (no `latest` anywhere, so the cursor cannot leak). The page-level group query drops the vacancy predicate and the `latest`/`all_outdated` columns. `total` counts the same free universe. Entitled mode keeps today's SQL behind `vacantOnly`.

Index impact (migration 090032): `ix_space_types_building_live ON space_types (building_id) INCLUDE (category_id, currency_id, rent_amount[, rent_mode]) WHERE removed_at IS NULL` (index-only scan for the free lateral; confirmations change only `vacant_count` and `last_confirmed_at`, which are not in it, so HOT updates and write cost are unaffected); `ix_buildings_published_listed ON buildings (published_at DESC, id DESC) WHERE status='published'`. `ix_space_types_building_vacant` stays. Extend `search-performance.integration.ts` to EXPLAIN both modes.

Tests for both modes: `describe.each` over `off` (existing assertions unchanged), `free`, `pass` in `public-pages` and `search` (this area), and in `viewings` / `engagement` (the engagement package); `PASS_REQUIRED` is read per call so one process runs all three. Add `assertNoVacancyLeak(json)` (no key matching `vacant|fullyLet|lastConfirmed|confirmedDaysAgo|outdated|latestUpdate`, no `contact`) and a **leak-by-behaviour test**: flip vacancy counts through the availability service and assert a free viewer's ids, order, `total`, cursors and rent ranges are byte-identical.

## 8. UI surfaces (no visual design)

- **Pass purchase** `/pass` (`ProtectedRoute`, `returnTo` kept): (1) form: M-Pesa number prefilled from the profile phone, price and days from `GET /me/pass`, line "extends your pass to DATE" when active, submit. (2) waiting: "Check your phone and enter your M-Pesa PIN", polls the charge every 3 s via `useQuery` `refetchInterval`, 120 s visible countdown, resumable from `pendingCharge` after a reload. (3) success: new expiry date, button back to `returnTo`. (4) failure by `failureCode`: cancelled, insufficient funds, wrong PIN, other, each with try-again. (5) timeout after 120 s still pending: "We have not heard from M-Pesa yet. If money left your account your pass will appear within a few minutes"; links to My pass.
- **My pass** card on the account page plus payment history list (receipt, amount, status). States: required off ("Everything is free right now"), none, active (expiry, days left, Extend), expired (last expiry, Buy again), payment pending, refunded.
- **Locked pattern**: one component `<Locked feature access>` renders the placeholder, an accessible label and the call to action: `lockedReason='login'` goes to login with `returnTo`, `'pass'` goes to `/pass?returnTo&feature`. Cards and detail pages read `access` from the payload they already fetch; `usePass()` (cached `GET /me/pass`) covers everything else. A 403 `PASS_REQUIRED` from any mutation sends the user to `/pass` with a toast. Strings in English and Kiswahili.

## 9. API summary (new routes)

| Route | Who | Notes |
|---|---|---|
| `GET /me/pass` | login | `{ required, price:{amountKes,durationDays}, active, current:{startsAt,expiresAt,source}\|null, canPurchase, extendsTo, pendingCharge }` |
| `POST /passes/purchase` `{msisdn}` | login | 202 `{ chargeId, status:'pending' }`; 409 `PASS_ALREADY_ACTIVE` |
| `GET /payments/charges/:id`, `GET /payments/charges` | owner | status, `failureCode`, receipt; lazy query |
| `POST /payments/mpesa/callback/:secret` | Safaricom | outside `api-v` |
| `GET /admin/payments/charges`, `/:id` | admin | filters status, purpose, user, dates; shows events, refunds, pass |
| `POST /admin/payments/charges/:id/requery` | admin | forced status query |
| `POST /admin/payments/charges/:id/refunds`, `PATCH /admin/payments/refunds/:id` | admin | record, then mark paid out with reference |
| `GET /admin/payments/summary` | admin | from the ledger view |
| `POST/GET /admin/payments/reconciliation` | admin | CSV in, run out |
| `POST /admin/passes`, `POST /admin/passes/:id/revoke`, `GET /admin/passes` | admin | grant and revoke, audited |

Rate limits: purchase and charge polling in the `moderate` tier (add to `rate-limit-routes.ts`); the callback is not rate limited by IP.

## 10. Migrations (this area reserves 090030 to 090033; the others have their own ranges, see `00-reconciliation.md` 4.1)

0. `20261219080029_widen_notification_events.ts`: foundation, the only widening of `ck_notif_event`.
1. `20261219090030_payments_ledger.ts`: charges, events, refunds, ledger view. **Done by the foundation** (no notification change).
2. `20261219090031_passes.ts`: `passes`, settings rows. **Done by the foundation.**
3. `20261219090032_search_free_indexes.ts` (P1): the two indexes (`CREATE INDEX` non-concurrent is fine at this size).
4. `20261219090033_payment_reconciliation.ts` (P1): runs table (append-only; already in the schema-guard list).

Each has a working `down` (round-trip test) and no `DELETE` outside the policy allow-list.

## 11. Work packages (file ownership; nobody edits another package's files)

Mapping to agents: WP0 is done by the foundation; **P1 = WP1, WP2, WP3, WP4** (backend); WP5 is empty (P3 owns `modules/viewings/**` and adds the gate); **F1 = WP6**; **F5 = WP7** (shared pages and components); the docs pass = WP8. P1's phase B also applies the call-site lines that P3 (featured, rating) and P4 (video embed, photo URLs) hand over for `search/**` and `public-pages/**`.

| WP | Owns | Depends on |
|---|---|---|
| WP0 foundation (done) | Migrations 090030 and 090031 (090032, 090033 move to WP4 and WP1); `v1/index.ts` mounting and empty router stubs; `app.ts` callback mount; `rate-limit-routes.ts`; boot validation of the payments names (`validate-env-payments.ts`); `.envExample`; `run-integration-tests.ts`; `deploy/crontab.example`; `lib/entitlement.ts`; `payments/port.ts` | none, first |
| WP1 payments | `v1/modules/payments/**` (port, registry, service, daraja, fake, callback, admin routes, reconcile), `jobs/settle-payments.ts`, `jobs/reconcile-payments.ts`, notification templates for N-20 to N-24 | WP0 |
| WP2 entitlement | `lib/viewer.ts`, `lib/entitlement.ts`, `middlewares/viewer.ts`, `modules/passes/**`, `jobs/remind-pass-expiry.ts`, `modules/payments/privacy.ts` (pass and charge erasure, via `lib/privacy-hooks.ts`; `data-requests/*` is not edited) | WP0, WP1 port |
| WP3 public gating | `modules/public-pages/**`, `modules/listers/**`, `lib/public-catalogue.ts` | WP2 |
| WP4 search | `modules/search/**` (service, schemas, fixtures, both integration tests) | WP2 |
| WP5 viewings gate | **Empty: the engagement package (P3) owns `modules/viewings/**` and adds the two `requireEntitlement(userId, 'viewing')` calls and the three-mode tests there.** | n/a |
| WP6 frontend pass | `frontend/src/pages/PassPage.tsx`, `components/pass/**`, `components/account/MyPassCard.tsx`, `hooks/usePass.ts`, `api/pass.ts`, pass i18n namespace | WP1, WP2 API |
| WP7 frontend locks | `components/shared/Locked.tsx`, `BuildingCard`, `BuildingBanner`, `SpaceTypeCard`, `UnitPriceCard`, `UnitDetailPage`, `BuildingDetailPage`, `SearchPage`, `AccountPage` (one mount line), `lib/building-summary.ts`, call modal | WP3, WP4 |
| WP8 docs | SRS v0.3 (BR-002, 007, 008, 009, 017, 026, 028, section 6.11), `DATABASE_DESIGN.md` | last |

Build order: WP0, then WP1 and WP2 in parallel (WP2 codes against the published `port.ts` and `hasActivePass`), then WP3, WP4, WP5, WP6 in parallel, then WP7, WP8.

## 12. Test strategy

- Unit: msisdn normaliser, Daraja password and payload builders, callback parser (success, each failure code, malformed), `canSee` matrix (guest, client, pass, expired pass, admin, agent, caretaker, maintainer, switch off), extension arithmetic, refund caps.
- Integration, fake provider: happy path (push, complete, pass active, N-20 written); **replay** (same callback twice, `onSucceeded` ran once, one pass row); wrong amount; unknown checkout id; forged secret (404); lost callback (no callback, `setQuery` success, job settles); expiry; late success after expiry; handler throws (charge stays pending, retry succeeds); two concurrent purchases (one pending row); duplicate receipt rejected; full and partial refund and pass revocation; over-refund refused; erasure with pending charge; reconciliation CSV matching.
- Callback simulation helper `postCallback(app, fake.complete(id, 'success'))` lives in `payments/test-helpers.ts`. No test touches Safaricom; mail keys stay blanked as today.

## 13. Open questions for the owner

1. Bypass list (D8): admin, Azkeja agents, per-building maintainers. Default: as designed.
2. Refund payout manual (D4). Default: manual, revisit after about 50 refunds.
3. Extend-while-active with a 14-day cap (D5). Default: as designed.
4. Retention period for ledger rows after account erasure. Default: 7 years, financial records only.
5. Paybill or Buy Goods till, and who holds the Daraja go-live. Default: Buy Goods till, `MPESA_TRANSACTION_TYPE=CustomerBuyGoodsOnline`.
6. Should an expired pass leave a free "checked this week" badge (gap report decision 4)? Default: no, follow the BRD.

## 14. Implementation notes (agent P1, branch `feature/release2-payments-passes`)

### Built

- **Migrations:** `20261219090032_search_free_indexes` (`ix_space_types_building_live`, `ix_buildings_published_listed`) and `20261219090033_payment_reconciliation` (`payment_reconciliation_runs`, append-only). 090030 and 090031 were foundation's.
- **payments** (`backend/v1/modules/payments/`): `msisdn`, `provider`, `daraja`, `fake-provider`, `provider-factory`, `service` (charge, settle, expire, callback, sync, sweeper, refunds, port), `admin`, `reconcile`, `privacy`, `routes`, `callback-routes`, `schemas`, `test-helpers`.
- **passes** (`modules/passes/`): `payment-handler` (purpose `pass`), `service`, `routes`, `schemas`, `reminders`. Admin grant uses the same chain-start rule as a purchase.
- **Viewer:** `lib/viewer.ts` (`Viewer`, `Access`, `makeViewer`, `buildViewer`, `canSee`, `access`, `entitlementError`, `requireViewerEntitlement`) and `middlewares/viewer.ts` (`attachViewer`, `viewerOf`). The pass is looked up only when the switch is on, the user is logged in and not staff.
- **Gating:** `public-pages`, `listers`, `lib/public-catalogue.ts` (`gatePhone` now takes `{ loggedIn }`) and `search`. Keys are omitted, never nulled; an `access` object is added to the building page, space-type page, lister profile and search page.
- **Search free mode:** `buildSearchQuery(filters, { vacancy })`. The free SQL never mentions `vacant_count`, `last_confirmed_at` or `latest` (unit-tested on the SQL text). New sorts `listed` and `name` with their own cursor kinds. Entitled viewers default to `sort=updated`, `vacantOnly=true`; free viewers to `sort=listed`, `vacantOnly=false`, and an explicit `sort=updated` or `vacantOnly=true` is 403 `PASS_REQUIRED` (401 for a Guest). The leak is tested by behaviour: flipping counts through the availability endpoints leaves a free viewer's responses byte-identical.
- **Templates:** N-20 to N-24 in `notifications/templates-payments.ts`. **Jobs:** `settle-payments`, `reconcile-payments`, `remind-pass-expiry`.

### Decisions beyond the design

- The payments port is installed as an import side effect of the payments router factory (`installPaymentsPort`), because `v1/index.ts` is closed. `ensureRegistered()` registers the purposes once per process so tests can install their own handlers.
- A unique partial index allows one pending charge per user and purpose, so a double tap cannot double-charge.
- Sweeper: claims rows older than 60 s with `FOR UPDATE SKIP LOCKED`, queries at most every 30 s. Expired charges are not re-queried; statement reconciliation catches a late success. Payment events are never rewritten.
- A callback IP allowlist (`MPESA_CALLBACK_IP_ALLOWLIST`, optional) answers 403 and records a rejected event. A wrong or unset callback secret is 404.
- 7-year ledger retention is recorded only; no purge job exists. Erasure revokes running passes, sets charge msisdn to `erased`, and exports a `payments` section.
- `phoneRequiresLogin` is omitted from the lister profile when the switch is on (the `access` object carries the reason); with the switch off the release 1 shape is unchanged.
- The new `access` key breaks strict `toEqual` assertions on search pages; the existing search test now uses `toMatchObject`.
- Surfaces others rely on: `payments/service.ts` (`setPaymentsProvider`, `ensureRegistered`, `handlePaymentCallback`, `sweepPendingCharges`), `lib/viewer.ts`, `middlewares/viewer.ts`, `getBaseUrl` in `search/search-fixtures.ts`, `summariseRent` and `searchBuildings(filters, viewer)` in `search/service.ts`.

### Daraja verification status

The Safaricom developer portal is a single-page app and could not be fetched. Checked against secondary sources only: sandbox `processrequest` URL, request fields, password formula (shortcode + passkey + timestamp, base64), `TransactionType` values, callback shape (`Body.stkCallback`, metadata items Amount, MpesaReceiptNumber, TransactionDate, PhoneNumber), result codes 1032 (cancelled), 1037 (timeout) and 2001 (wrong PIN), and the published callback IP list.

**Not verified against official documentation:** the STK Query path and response shape, the OAuth path, the production host, ResultCode 1 as insufficient funds, the "still processing" behaviour (code 4999 is treated as processing), and whether the timestamp is expected in Nairobi time (EAT is used). Any unknown query answer counts as processing, which is never terminal, so a wrong guess delays a settlement and does not wrongly settle or fail one. Run the sandbox end to end before go-live.

### Not done

- Phase B call sites (featured and rating in search and public pages, video and photo wiring): P3 and P4.
- Admin UI and frontend (WP6, WP7), docs work package (WP8).
- Real Daraja go-live and credentials.

### 14.1 Phase B wiring (branch `feature/release2-phase-b`)

- **Search:** `searchBuildings` builds every card through one `toCards`, so a featured card is built exactly like an item for the same viewer (a free viewer's featured cards carry no vacancy keys). Page 1 (no cursor) calls `pickFeaturedBuildings` and returns `featured[]` (`label: 'featured'`); `matchBuildings(ids)` is `buildSearchQuery(..., ids)` with every filter plus `b.id = ANY(ids)`. `areaId` is null for a radius search. Items, total, order and cursors are untouched. Every card has `rating { average, count }` from one `ratingSummaries(ids)` call.
- **Public pages:** the building page adds `rating` (average, count, 1 to 5 distribution) and `videos`; the space-type page adds `videos` (that unit's tours plus whole-building ones). Videos are not gated. The services page calls `applyFeaturedProviders` (items gain `featured` and `label`) and uses the Nairobi date for the schedule window.
- **Photo driver:** `f.storage_driver` is selected and passed at every `photoUrls` call in `search`, `public-pages` (cover, space-type thumbnail, photo lists, provider logo), `listers` and `buildings`. Not changed (P3 files, outside this scope): `modules/ads/{banners,service,images}.ts` still call `photoUrls(publicId)` with the current upload driver, which is correct while an environment holds one driver.
- Tests: `search/search-phase-b.integration.ts` (featured in off, free and pass modes, byte-identical free responses with a placement while vacancy counts change, ratings, videos, R2 versus Cloudinary rows, services order).
