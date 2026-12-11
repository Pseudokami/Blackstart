# BLACKSTART — Workspace Engineering Rules & Invariants

## 1. Non-Negotiable Technical Constraints
- **Versions:** Node.js 26.13.1 (LTS), Next.js 16.4.5 (App Router, Turbopack), React 19.3.0, TypeScript 6.0, Tailwind CSS 4.3.5, Zod 4.6.7, Python 3.14.10, FastAPI 0.164.0, PostgreSQL 18.7.
- **TypeScript 6.0 Compliance:** Never use deprecated `baseUrl` in `tsconfig.json`; use explicit relative prefixes in `paths` (e.g., `"@/*": ["./src/*"]`) and set `"types": ["node"]`. Zero `any` types, zero `@ts-ignore`, and zero unhandled promise rejections.
- **Tailwind CSS v4.3.5 Compliance:** Never generate a `tailwind.config.js` or `tailwind.config.ts`. Define all design tokens inside `src/app/globals.css` using `@import "tailwindcss";` and `@theme`.
- **Database Safety:** Do NOT install release-candidate ORMs (e.g., avoid `drizzle-orm@rc` due to unstable migration codecs). Use versioned SQL migrations (`supabase/migrations/`) paired with strictly typed parameterized queries (`pg` / Supabase client) and Zod 4.6.7 runtime response parsing.
- **No Placeholders:** Output complete, production-ready files. Never emit `// ... rest of code`, mock stubs in core calculation paths, or broken imports.

## 2. Security, Privacy & Operational Boundaries
- **Air-Gapped OT Posture:** Blackstart is strictly read-only relative to physical power grid infrastructure. Never model or expose endpoints that send write commands to breakers or SCADA actuators.
- **RA 10173 (Philippine Data Privacy Act):** Hash all consumer account numbers using SHA-256 with a server-side tenant salt before persisting or passing records to the Python ML engine. Never expose residential PII in client bundles or logs.
- **Multi-Tenant Isolation:** Every business table MUST enforce PostgreSQL Row-Level Security (RLS) scoped to `organization_id` and verified against JWT claims.
- **CSV Upload Hardening:** Sanitize all ingested rural Electric Cooperative (EC) CSV/XLSX cells against formula injection (strip leading `=`, `+`, `-`, `@` characters) and enforce a 10 MB upload cap.

## 3. UI & Readability Guardrails
- **No background motion (team decision, 2026-12-11):** The animated "Antigravity" canvas mesh was removed because it hurt readability. Do not reintroduce animated or decorative backgrounds behind content.
- **Light, high-contrast theme:** Paper background (`--color-page`) with body text at WCAG AA contrast or better. Design tokens live in `src/app/globals.css` `@theme`.
- **Typography:** Atkinson Hyperlegible Next for UI and body text, Source Serif 4 for headings, Atkinson Hyperlegible Mono only for numeric/tabular data (`tabular-nums-mono`). No tiny uppercase tracked labels below `text-xs`.
- **Motion:** Honor `prefers-reduced-motion: reduce`. Interactive elements keep visible focus states.

## 4. Verification Protocol Before Completing Any Phase
1. Run `npm run typecheck` (`tsc --noEmit`) and `npm run lint` — must exit 0.
2. Run `pytest` and `ruff check` inside `services/analytics` — must exit 0.
3. Verify live rendering and interactive DOM states in the Antigravity browser preview without console errors or React hydration warnings.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
