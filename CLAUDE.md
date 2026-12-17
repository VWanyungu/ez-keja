---
title: "Synergetic Project Instructions"
description: "Entry point for Claude in Synergetic repositories. Points to the synergetic-standards skill, which holds the stack, git workflow and React frontend rules."
---

# CLAUDE.md: Synergetic Project Instructions

This repository follows Synergetic's engineering standards. They live in the **`synergetic-standards`** skill:

```
.claude/skills/synergetic-standards/
├── SKILL.md                     # Start here: which reference to read, and the core rules
└── references/
    ├── tech-stack.md            # Stack selection
    ├── git-workflow.md          # Branches, commits, PRs
    └── react-guidelines.md      # React frontend patterns
```

**Before any code change, branch, commit or dependency addition, read `.claude/skills/synergetic-standards/SKILL.md`** and the reference files it points to.

## Quick reference

- **Frontend:** React + TypeScript + Vite, Tailwind + shadcn/ui, TanStack Query (`useQuery` / `useMutation`), React Router with `ProtectedRoute`, react-hook-form + zod, Sonner, Bun
- **Backend:** Node + Express + TypeScript, Knex migrations
- **Auth:** Better Auth · **Files:** Cloudinary / R2, not SharePoint (owner decision below) · **DB:** PostgreSQL (or MySQL)
- **Hosting:** VPS (production: Contabo, nginx behind Cloudflare; standards default: DirectAdmin / HostPinnacle), PM2 · **CI/CD:** GitHub Actions
- **Monitoring:** Uptime Kuma, Prometheus, Grafana → Discord / MS Teams · **DNS:** Cloudflare
- **Branches:** `feature/123-short-description` · **Commits:** `feat(scope): description`

## Project-specific notes

khunt is a vacant-space search platform. The backend is in `backend/`; setup, configuration, scripts, jobs,
backups and deployment are in [`backend/README.md`](backend/README.md). The schema's source of truth is
`Documentation/architecture/DATABASE_DESIGN.md`.

**Owner decisions that override the standards' defaults** (do not re-propose the defaults):

- **Files: Cloudinary in dev and staging, Cloudflare R2 in production, never SharePoint.** Uploads go server-side as the
  raw request body (no multipart): type from Content-Type, checked against magic bytes, then a signed request to the
  storage provider (`STORAGE_DRIVER=cloudinary|r2`, see `Documentation/architecture/release2/04-storage-video-prod.md`).
  Cloudinary keys are `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Tests use a fake client, never the real service.
- **Dev keeps what we have; production follows the Azkeja BRD** (decided 2026-12-17): Contabo VPS, Cloudflare R2, M-Pesa Daraja.
  Dev and tests use fake providers.
- **Auth: Better Auth is kept, plus first-party access and refresh tokens.** The refresh token is delivered only
  as an httpOnly `khunt_refresh` cookie (`Path=/auth`, `SameSite=Lax`, `Secure` in production), never in a JSON body.
- **Notifications: e-mail only** (Gmail in staging, Usesendy in production), plus the in-app list. No SMS.
- **No in-app messaging between users** (decided 2026-12-17). A client contacts a lister by viewing request or by phone;
  the in-app notification list stays. No SMS or WhatsApp: `notification_deliveries.channel` accepts only `email`.
- **Release 2 is built now** (decided 2026-12-17), including advertising, reviews, alerts, video tours, the House Hunter
  Pass and assisted search. Designs are in `Documentation/architecture/release2/`. The pass gate sits behind
  `PASS_REQUIRED`, which defaults to off (release 1 is free). Assisted search is behind `ASSISTED_SEARCH_ENABLED`
  (also off) until legal advice on the Estate Agents Act is received. Advertising is no longer on hold; ad sales and
  billing stay offline, and refunds and earnings payouts are recorded only (paid by hand). What is built, switched
  off and not yet verified: `Documentation/release2-status.md`. Who owns which file, migration and notification code is
  `Documentation/architecture/release2/00-reconciliation.md`.
- **No "Rent on interest":** every space type has a fixed rent. **No self-registration for listers:** an admin onboards
  landlords, agents and caretakers by invitation; only hunters (role `client`) register themselves. **No geotagging**
  of verification photos for now.
- **Phone numbers are shown to logged-in users only** (BR-009); once `PASS_REQUIRED` is on, a pass is needed as well.

**Working notes**

- Never run `migrate:rollback` against a shared database (it reverts a whole batch). The development database is the
  test database; integration tests run on a throwaway `khunt_test_<timestamp>` database created by `scripts/run-integration-tests.ts`.
- Run tests with `bun run test` and `bun run test:integration`, not a bare `bun test`: the scripts blank the mail
  provider keys so no test can send real e-mail. See `backend/README.md`.
- Cron jobs live in `backend/jobs/` and are scheduled in `deploy/crontab.example`; production deploys run
  `bun run preflight` before the API reloads (`backend/README.md`, `deploy/SERVER_SETUP.md`). In dev and tests payments,
  storage, video and mail are fake; `PAYMENTS_PROVIDER=daraja` and `STORAGE_DRIVER=r2` are real and need their keys.
- Every `*.integration.ts` under `backend/v1/` is picked up by `bun run test:integration` automatically.
- Per-process state (commute cache, Maps counter, rate limiter) and the two connection pools per process are why
  the API runs as one PM2 instance; read "Per-process state and PM2" in `backend/README.md` before changing that.
