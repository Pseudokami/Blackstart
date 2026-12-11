# Blackstart

A decision platform for private distribution utilities (Meralco first) that fund turnarounds of struggling rural electric cooperatives. It shows where losses are leaking money, when each capital tranche should be released, and how much can be committed without weakening the utility's defense against fuel shocks and grid stress.

Blackstart is **read-only toward the grid**: it never sends commands to breakers or SCADA equipment. Consumer account numbers are hashed (SHA-256 with a tenant salt) before they're stored or analyzed, in line with the Data Privacy Act of 2012 (RA 10173).

> **Demo data is synthetic.** The cooperative names are used for illustration only. Every figure in the app is generated and does not describe any cooperative's actual performance.

## Modules

| Screen | What it does |
|---|---|
| **Feeder Triage** (`/dashboard/feeders`) | Upload a cooperative's CSV. Formula-injection cells are cleaned, account numbers are hashed, and each feeder's loss is split into technical and non-technical. Feeders are ranked and mapped by the money they lose above the ERC cap |
| **Capital Tranches** (`/dashboard/tranches`) | Each tranche releases only when data confidence ≥ 95%, the 3-month rolling loss ≤ target, and collection efficiency ≥ 95%. Includes a first-year ROI calculator. The **Gate Decision Log** records each evaluation (CEO or EC General Manager), re-checked on the server, with what-if overrides marked SIMULATED |
| **Macro Shield** (`/dashboard/macro-shield`) | 1,000-run Monte Carlo simulation of fuel shocks, El Niño hydro derating, PSA hedging and the Pax Silica load (3,000 or 5,000 MW). Outputs a Safe CAPEX Ceiling, the grid alert level and an ILP dispatch advisory. **Saved Scenarios** stores named runs (re-run on the server) so they can be loaded back later |
| **ERC Report** (`/dashboard/erc-report`) | System Loss Segregation report with recorded sign-offs: Prepared (Field Auditor), Reviewed (EC General Manager), Approved (CEO) and Noted (ERC Compliance). Each signature stores a SHA-256 digest of the report figures, so the page shows whether the figures changed after signing. Save it as a PDF from the browser's print dialog |
| **Field PWA** (`/field`) | Offline inspection logging (IndexedDB) that syncs once the device is back online |

ERC loss caps used: Cluster 1 = 12%, Cluster 2 = 10.25%, Cluster 3 = 8.25%. Meralco's benchmark: 5.72%.

## Run it locally (Windows, macOS or Linux)

Requirements: Node.js 24 or newer, and Python 3.14.

```bash
# 1. Web app dependencies
npm install

# 2. Secrets: generate three random values and save them in apps/web/.env.local
#    (the file is gitignored; never commit it)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`apps/web/.env.local`:

```
BLACKSTART_SESSION_SECRET=<64 hex chars>
BLACKSTART_TENANT_SALT=<64 hex chars>
BLACKSTART_INTERNAL_API_KEY=<64 hex chars>
ANALYTICS_SERVICE_URL=http://127.0.0.1:8000
NEXT_PUBLIC_APP_NAME=Blackstart
TZ=Asia/Manila
```

```bash
# 3. Python analytics service (optional: the web app falls back to TypeScript engines without it)
cd services/analytics
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt     # macOS/Linux: .venv/bin/python
# Start it with the same salt and key as .env.local:
BLACKSTART_TENANT_SALT=<salt> BLACKSTART_INTERNAL_API_KEY=<key> \
  .venv/Scripts/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 4. Web app (from the repo root)
npm run dev          # development, http://localhost:3000
# or: npm run build && npm run start   for the production build
```

**Demo login:** `ceo@meralco-blackstart.ph` / `Blackstart!2026`. The login page also has a "Fill Demo Executive Credentials" button.

Each analysis response says which engine produced it (`engine_source`): `fastapi-*` means the Python service, `ts-fallback` means the built-in TypeScript engine.

## Checks

```bash
npm run typecheck && npm run lint && npm test        # web
cd services/analytics && .venv/Scripts/python -m pytest && .venv/Scripts/python -m ruff check .
```

## Architecture

```
apps/web            Next.js 16 (App Router) + React 19 + Tailwind 4 + Zod 4
  src/app             pages and API routes (/api/auth/*, /api/v1/*)
  src/proxy.ts        route guard: signed-in session required for /dashboard, /field, /api/v1
  src/lib             domain engines (TypeScript fallback), auth, CSV hardening, privacy hashing
services/analytics  FastAPI: Isolation Forest feeder disaggregation, Monte Carlo macro stress
db/migrations       PostgreSQL schema with row-level security per organization (applied by apps/web/scripts/db-migrate.mjs)
```

The web app calls the analytics service from the server with a ~2-second timeout. If the service is slow or down, it falls back to TypeScript implementations of the same calculations, so the demo never breaks.

## Deployment (Vercel + Supabase Postgres)

Production: https://blackstart-mauve.vercel.app (Vercel project `blackstart`, root directory `apps/web`, region `sin1` Singapore). Every push to `main` deploys.

- **Database:** Supabase Postgres. `DATABASE_URL` in Vercel is the project's **Session pooler** string (`*.pooler.supabase.com:5432`). Don't use the direct connection (IPv6-only on the free plan) or the transaction pooler (the migration runner holds a session lock). Supabase's Data API should stay off for the `public` schema; the app doesn't use it.
- **Migrations:** `apps/web/vercel.json` runs `node scripts/db-migrate.mjs` before `next build`. It applies each file in `db/migrations/` once (tracked in `schema_migrations`) and seeds the demo account.
- **Secrets:** `BLACKSTART_SESSION_SECRET` and `BLACKSTART_TENANT_SALT` are set in the Vercel project (Production and Preview).
- **Row-level security:** the app runs every query as the `blackstart_app` role (no RLS bypass) with the tenant claim set, so isolation holds even though it connects with the database owner's login. Sign-offs, saved scenarios and gate decisions are append-only: the app role has no UPDATE or DELETE on those tables (migration 006).
- **Python service:** not deployed. The web app falls back to its TypeScript engines (`engine_source: ts-fallback`).
- **Checks:** `/api/health` reports `database.mode` (`postgres` or `memory`) and whether it is connected.

To run migrations by hand against any database: `DATABASE_URL=... node apps/web/scripts/db-migrate.mjs`.

## Accounts, organizations and roles

- **Sign-up creates a new organization.** The founder becomes its admin, with the role that matches the organization type: distribution utility → CEO Portfolio View, electric cooperative → EC General Manager, regulator → ERC Compliance Read-Only. Nobody picks their own role.
- **Everyone else joins by invitation.** An admin invites an email address with a role from **Members** (`/dashboard/members`). The link works once and expires in 7 days. Admins can also change roles, grant admin rights, deactivate and reactivate members, and make one-hour password reset links.
- **Screens by role** (enforced in `src/proxy.ts` for pages and `src/lib/session-guard.ts` for APIs; rules in `src/lib/access.ts`):

| Screen | CEO | EC General Manager | Field Auditor | ERC Compliance |
|---|---|---|---|---|
| Macro Shield | yes (saves scenarios) | yes (saves scenarios) | no | view only |
| Feeder Triage | yes (uploads) | yes (uploads) | view only | view only |
| Capital Tranches | yes (records decisions) | yes (records decisions) | no | view only |
| ERC Report | signs Approved | signs Reviewed | signs Prepared | signs Noted |
| Field PWA | yes | yes | yes | no |
| Members | admins only | admins only | admins only | admins only |

- **Live account checks.** Every API call re-reads the account (cached 15 seconds per server instance). A role change applies within seconds, a deactivated member is signed out, and a password reset ends all older sessions.
- **Email verification.** Founders must confirm their email before signing reports, recording gate decisions, saving scenarios or inviting people. Invited members are confirmed by accepting the invitation.
- **Password reset.** `/forgot-password` emails a one-hour link. The answer is the same whether or not the account exists.
- **Rate limits** are shared across all server instances through Postgres (`blackstart_rate_limit_hit`, migration 007), with per-instance memory as the fallback.
- Invitation and reset tokens are stored only as SHA-256 hashes. Invitations and tokens are never deleted, only marked used or revoked.

## What is demo-grade

These are known and tracked in [ROADMAP.md](ROADMAP.md) Part D:

- Dashboards still read the generated dataset in `apps/web/src/lib/ph-grid-data.ts`. The same data is seeded into Postgres (migration 003) but the charts don't query it yet.
- Without `DATABASE_URL` (local development), accounts and uploads live in server memory and reset on restart. The dashboard header shows which mode is active.
- Email delivery is off until `RESEND_API_KEY` and `BLACKSTART_MAIL_FROM` are set. Until then, admins share invite and reset links themselves, and new organization founders can't confirm their email (so they can't sign or invite yet).
