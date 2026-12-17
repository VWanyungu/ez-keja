# Azkeja BRD v0.1 vs khunt: gap report

Reviewed: *Azkeja Business Requirements Document* (v0.1 first draft) against `staging` at `d7420d9`.
Focus: the **House Hunter Pass** gate, i.e. what a guest or free user sees and what needs a pass.

## 1. What the BRD says

| | Visible to everyone (free) | Needs a House Hunter Pass |
|---|---|---|
| Revenue model, p.11 | Searching, photos, amenities, the map, nearby services | **Current vacancies, caretaker contacts, vacancy alerts, viewing bookings** |
| BR2 | | Current vacancies **and the date each was last verified** |
| BR5 | | Contact the caretaker or manager |
| BR6 | | Book a viewing and join the queue shared with walk-ins |
| BR12 | | Alerts when a matching unit becomes vacant |

Pass: **KES 200, paid once by M-Pesa, valid 14 days, no auto-renewal** (BR15).
Timing: **everything is free at launch (release 1, mid-Jan 2027); the pass starts in release 2** (BR2, BR5, BR6 say "needs a pass from release 2"; BR15 is release 2).

Your summary ("all info except vacancies, contact, viewing booking") matches the BRD, with two additions you did not list: the **last-verified date** and **vacancy alerts** are also behind the pass.

## 2. What khunt does today

There is no pass, subscription or payment concept anywhere (no tables, no module). The only access rule is **logged in or not**:

| Item | Today | Where |
|---|---|---|
| Vacant count per space type | Public to guests | `public-pages/service.ts` `toSpaceTypeFields` (`vacantCount`, `fullyLet`) |
| Last verified date, "May be outdated" | Public to guests | same file (`lastConfirmedAt`, `confirmedDaysAgo`, `outdated`, `latestUpdate`); `search/service.ts` cards |
| Search results | **Built around vacancy**: only buildings with a vacant space type appear (BR-002), rent range is over vacant types only, default sort is "newest update", `total` counts vacant matches | `search/service.ts` lines 78, 118, 250 |
| Contact name | Public to guests | `toContact` returns `displayName` to everyone |
| Contact phone | Logged-in users only (BR-009) | `gatePhone` in `lib/public-catalogue.ts:86` |
| Tap-to-call event | Accepts guests | `POST /buildings/:id/contact-events`, optional session |
| Viewing requests | Login only | `viewings/routes.ts` (`requireSession`) |
| Enquiries (in-app messages to the lister) | Login only | `enquiries/routes.ts` |
| Vacancy alerts | **Not built** | no saved-search or alert code; notifications are lister reminders only |
| Map, photos, nearby services, commute | Public | fine, matches the BRD |

Frontend: nothing hides vacancies. `BuildingCard`, `BuildingBanner`, `SpaceTypeCard`, `UnitPriceCard`, `UnitDetailPage` and `BuildingDetailPage` (the "N vacant" summary) all render vacancy and freshness for everyone. There is no viewing or enquiry UI yet, only the call modal.

## 3. Changes needed

### A. Entitlement (new, backend)

1. Migration: `payments` (user, provider ref e.g. M-Pesa checkout request id and receipt, amount, phone, status, raw callback) and `passes` (user, `starts_at`, `expires_at = start + 14 days`, payment id). One-off, no renewal field.
2. `hasActivePass(userId)` in `lib/`, plus a single resolved viewer context (`{ loggedIn, pass }`) that services receive instead of the bare `AuthContext`.
3. Bypass for people who must see vacancies for their job: admin and staff, and maintainers of that building. Confirm the list.
4. A config switch (e.g. `PASS_REQUIRED`, default **off**) so release 1 ships free and release 2 flips it on. Without it the BRD's own timing cannot be met.
5. M-Pesa STK push, a callback endpoint (idempotent, signature or IP checked), a pending/failed/expired state, receipts and an admin view of payments. The SRS and `DATABASE_DESIGN.md` currently say "no payment tables" (BR-017, BR-026), so those documents change too.

### B. Responses must be gated on the server

Hiding in React alone leaks through the API. For a viewer without a pass:

| Endpoint | Remove or replace |
|---|---|
| `GET /buildings/:id/public` | `vacantCount`, `fullyLet`, `lastConfirmedAt`, `confirmedDaysAgo`, `outdated`, `latestUpdate`; the whole `contact` block (name too, not just phone) |
| `GET /space-types/:id/public` | same fields |
| `GET /search` | `latestUpdate`, `outdated`; vacancy filtering, ordering and counts (see C) |
| `POST /buildings/:id/contact-events` | require login and pass (it implies a call was made) |
| `POST /space-types/:id/viewings` and the viewing transitions a hunter uses | require pass (403 with a stable code such as `PASS_REQUIRED`) |
| `POST /space-types/:id/enquiries` | see decision 2 below |

Return a small `access` object (`{ vacancies, contact, viewing }`) so the frontend knows whether to show a lock rather than guessing from missing fields.

### C. Search has to be reworked (the biggest change)

Search currently lists a building only if it has a vacant space type. If vacancy is paid, that rule **is** the leak: appearing in results, the count, the sort and the rent range all reveal vacancy.

- Non-pass viewers: list all published buildings (and all live space types), rent range over all live types, default sort not tied to "last updated", no vacancy label.
- Pass holders: keep today's behaviour as a "vacant now" filter or default, with freshness shown.
- Update `search.integration.ts`, `search-performance.integration.ts` and the SRS items BR-002, BR-028, FR-SRC-001/005/007/008.

### D. Viewing booking

- Gate behind the pass.
- The BRD's model differs from what is built: BR6 is a **queue shared with walk-in hunters, with priority where the landlord agrees**. Today it is request, then lister accept, decline or counter-propose. A queue and a "landlord agrees to priority" flag are not modelled.

### E. Vacancy alerts (BR12, release 2, not built)

Saved criteria per pass holder; a hook where a count goes from 0 to above 0 (`availability/service.ts`); check the pass is still active at send time; e-mail plus the in-app list. The BRD's cost table assumes **SMS** (Mobile Sasa, sender-ID fees), which contradicts the owner decision "notifications are e-mail only". See decision 3.

### F. Frontend

- Locked states in place of vacancy, last-verified and contact: `BuildingCard`, `BuildingBanner`, `SpaceTypeCard`, `UnitPriceCard`, `UnitDetailPage`, `BuildingDetailPage` (the "N vacant" summary and `lib/building-summary.ts`), the call modal. Each lock leads to log in, then buy the pass.
- New: pass purchase page (phone number, STK prompt, waiting and result states), "My pass" with the expiry date on the account page, expiry reminder.
- A `usePass()` hook or an `access` field in the existing queries, so components do not each check.
- English and Kiswahili strings for all of it.

### G. Tests and docs

Update `public-pages`, `search`, `engagement` and `viewings` integration tests; add pass, payment-callback and expiry tests; revise SRS v0.3 (BR-002, BR-007, BR-008, BR-009, BR-017, BR-026, BR-028, §6.11 revenue) and `DATABASE_DESIGN.md`.

## 4. Decisions needed from you

1. **Gate from day one, or free at launch?** **Decided 2026-12-17: free at launch.** Build the gate, ship release 1 with the switch off.
2. **Enquiries (in-app messages).** The BRD does not mention them. They are a second contact channel and bypass the gate unless they need a pass too. Also, "Rent on interest" prices are currently obtained by sending an enquiry (SRS OQ-27), which a paywall would break.
3. **SMS or e-mail for alerts.** BRD costs SMS; the project owner decision is e-mail only.
4. **Last-verified date.** BR2 puts it behind the pass, but "fresh data" is also the BRD's main selling point (p.5). Consider a free building-level "checked this week" badge. Follow the BRD unless told otherwise.
5. **Phone numbers.** Today: login only (BR-009, owner decision). BRD: pass. Recommended: login **and** pass once the switch is on.
6. **Exact map pin.** BRD says the map is free; BR-019 (exact pin for logged-in users only) is still TBD. No gate needed unless you want one.

## 5. Other BRD differences, outside the pass gate

These are not part of your ask but will surprise you later:

- **Landlords cannot edit data (BR9); only Azkeja agents do (3 at start).** Today `landlord` and `agent` can self-register and edit buildings. Your earlier note that listers are onboarded, not signed up, points the same way. Roles to rework: agent, caretaker (report vacancies only), landlord (no edit).
- **Weekly verification with a time-stamped, geotagged photo** (KES 50 each, monthly spot checks) is not modelled; the current verification module is staff review of a lister and a building.
- **Storage and hosting.** BRD: Cloudflare R2, Contabo. Project: Cloudinary, HostPinnacle/VPS. BRD cost table to be corrected, or the owner decision revisited.
- **Release 2 features not started:** reviews (BR11), video tours (BR10), featured placement (BR13), assisted search at KES 1,500 including refund rules (BR16), ads (BR14, already on hold).
- **Revenue model changed** from "advertising only" (SRS D-12) to pass + assisted search + ads + featured placement. Success measures now include 100 passes and 10 assisted searches a month.
- **Estate Agents Act (Cap. 533)** legal advice is a precondition for selling assisted search.
