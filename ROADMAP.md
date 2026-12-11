# Blackstart Roadmap

**Deadline: Saturday, December 12, 2026.** The sections in order:

- **Part A:** the build plan for tomorrow, worked through top to bottom.
- **Part B:** the rules every change must follow.
- **Part C:** the demo script.
- **Part D:** work for after the deadline.

The source documents are `Blackstart.pdf` (product spec) and the two memos (Product Recommendation, Go-to-Market). **The memos are dated November 28, 2026 and win wherever they disagree with the PDF.**

Legend: `[x]` done · `[ ]` to do · `[~]` partly done, see the note

**Status (Dec 11, evening):** A1–A4 done and verified: 9 web tests, 6 Python tests, typecheck, lint, production build, a 15-step end-to-end smoke test, and a browser check of every page with no console errors.

---

## Part A: Build plan for tomorrow

### A1. Runs cleanly (do first; everything else depends on it)
- [x] `npm install` (root) and the Python venv in `services/analytics`
- [x] Create `apps/web/.env.local` with generated secrets (never committed)
- [x] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` all pass
- [x] `pytest` and `ruff check` pass in `services/analytics`
- [x] Web app and analytics service both start, and every page loads after signing in

### A2. Make the product match the memos
- [x] **Regulator loss clusters:** the code uses "Cluster 3 / Cluster 4". The memos say Cluster 1 = 12%, Cluster 2 = 10.25%, Cluster 3 = 8.25%, and there is no Cluster 4. Fix it in the TypeScript data, the database schema and seed, the landing page, and the CSV upload route
- [x] **Collection efficiency in the tranche gate:** the spec says tranches release on "verified kWh-loss reduction **and collection efficiency**". Add it to the tranche data, the gate rule, the table and the tests
- [x] **Label the sample data:** the cooperative names are real but every figure is made up. Label it "synthetic demo data" wherever figures appear, so a panelist doesn't take it as real cooperative data
- [x] **Pax Silica demand:** the PDF says 3 GW and the memos say several thousand MW, with one estimate of at least 5,000 MW. Let the user choose 3,000 or 5,000 MW in the simulator (TypeScript and Python)

### A3. Finish the spec's Week 3 demo screens
- [x] **ERC System Loss Segregation report** (spec Week 3, item 3), saved as a PDF from the browser's print dialog: technical vs non-technical loss for each cooperative and feeder, above-cap cost, tranche gate status, a Data Privacy Act note, and **executive sign-off lines** (the spec's "sign-off dossier")
- [x] **Feeder Triage map** (spec Week 3, item 2): feeders plotted by location, with dot size showing their above-cap cost
- [x] Link both from the navigation

### A4. Fix things that would break the demo
- [x] Docker: add `BLACKSTART_SESSION_SECRET` to the `web` service in `docker-compose.yml`, otherwise sign-in fails
- [x] Role dropdown: keep it as a "view as" preview for the demo, but make the label say so. The server still uses the signed-in role

### A5. Ship it
- [x] `README.md`: what it is, how to run it, the demo login, the architecture, and which parts are demo-grade
- [x] Re-run all checks, then commit and push to `Pseudokami/Blackstart`. **Don't commit the memos, the PDFs or `.env.local`**
- [x] Deploy to Vercel: https://blackstart-mauve.vercel.app (auto-deploys from `main`)

---

## Part B: Rules (to prevent mistakes)

1. **Numbers come from the memos.** Use these figures, and don't invent new statistics:

   | Figure | Value | Source |
   |---|---|---|
   | ERC loss caps | Cluster 1 = 12%, Cluster 2 = 10.25%, Cluster 3 = 8.25% | memos [2][3] |
   | Meralco system loss | 5.72% (Q1 2026, 12-month average) | PDF and memo |
   | Meralco retail rate | ₱12.39/kWh | PDF |
   | Cooperatives breaching caps | 36 of 121 | memo [2] |
   | Above-cap losses absorbed in 2025 | ₱1.7B | memo [4] |
   | Pricing | ₱100,000/month per portfolio, ₱150,000 onboarding, ₱25,000/month co-op license | memos (supersedes the PDF's ₱250,000) |
   | Data Confidence gate | below 95% blocks a tranche | all three documents |
   | Build budget / NPV / IRR | ₱303,000 / ₱1.66M / 65.7% | Product memo |

2. **Read-only toward the grid.** Never add anything that sends commands to grid equipment (`AGENTS.md`).
3. **Privacy:** consumer account numbers are hashed before they're stored or sent to the Python service. No real personal data anywhere, including in the sample data.
4. **Synthetic data is labeled as synthetic.**
5. **Each change gets checked before the next starts:** run the typecheck and tests after every step, not only at the end.
6. **Never commit** `.env*`, the memos, the PDFs, or anything containing secrets or team members' personal details.
7. **Keep the Python and TypeScript engines in step:** if one changes, change the other.

---

## Part C: Demo script (3 minutes, from the spec's Week 4)

1. Landing page: the problem in one line (36 of 121 cooperatives over their cap, ₱1.7B absorbed in 2025)
2. Sign in with the demo executive account
3. **Feeder Triage:** upload the messy cooperative CSV. Formula-injection cells get cleaned, account numbers are hashed, and the feeders bleeding the most money rise to the top of the map and table
4. **Macro Shield:** move the Pax Silica slider from 0% (power generated on site) to 100% (drawn from the Luzon grid). The Safe CAPEX Ceiling drops and the grid alert changes. This also answers the panel question "what if Pax Silica builds its own plant?"
5. **Capital Tranches:** force data confidence to 89.5%. The gate locks. Then show the collection efficiency check
6. **ERC report:** generate the System Loss Segregation report, save it as a PDF, and show the sign-off lines
7. **Field app:** go offline, log an inspection, come back online, then sync

Backup: if the Python service is down, every screen still works on the TypeScript engines. Each response says which engine ran (`engine_source`).

---

## Part D: After the deadline (production readiness)

### Database
- [x] Set up Postgres (Supabase, session pooler), migrations 001–007 applied on deploy, `DATABASE_URL` set in Vercel; verified live (sign-up, CSV, field sync, audit log)
- [x] Store users in `public.users`
- [x] Save uploads, field inspections (`INSERT ... ON CONFLICT (id) DO NOTHING`) and audit log entries
- [ ] Load cooperatives, feeders, telemetry, tranches and WESM price curves from Postgres instead of `ph-grid-data.ts`
- [x] Test that one organization can't read another's rows (row-level security; checked against a local Postgres, 9/9)
- [x] Governance records (migration 006): ERC report sign-offs, saved Macro Shield scenarios and the tranche gate decision log, append-only, verified live

### Accounts and security
- [ ] Remove the demo account and the fill-credentials button, or put them behind a flag
- [x] Roles come from the organization type (founder) or the admin's invitation; nobody picks their own. Each sign-up creates its own organization
- [x] Check roles on the server for every page (proxy) and API (live account check)
- [x] Shared rate limiting (Postgres, migration 007)
- [x] Password reset and email verification (single-use hashed tokens; email through Resend when configured)
- [ ] Configure email delivery in Vercel (`RESEND_API_KEY`, `BLACKSTART_MAIL_FROM`, a verified sending domain)

### Features
- [ ] XLSX upload; look up cooperative caps and costs in the database instead of guessing from feeder-code prefixes
- [ ] Show the Python service's `/v1/analytics/feeder-load` endpoint in the UI
- [ ] Field app: web app manifest, service worker, photos
- [ ] ILP alerts actually sent to customers; ERC filings in the official format
- [ ] Load IEMOP/WESM market data on a schedule (the spec's "resilient ingestion workers")

### Quality and operations
- [ ] Tests for the API routes and the auth flow; a GitHub Actions workflow running every check
- [ ] An always-on host for the Python service if cold starts exceed the web app's 2-second timeout
