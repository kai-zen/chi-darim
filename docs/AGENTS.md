# چی داریم؟ — Agent instructions

Build the private four-person family meal planner described in `docs/`. Read all documents in `docs/` and `docs/schema.sql` before implementing. The schema is a reference migration, not an instruction to reset a database. If existing code conflicts with the specification, report it before changing the contract. Do not silently add features or infrastructure.

## Non-negotiables
- One Next.js App Router TypeScript app, Node runtime, SQLite via better-sqlite3, parameterized SQL, one database file. No NestJS, Redis, socket, separate DB server, external auth or paid services.
- Four seeded family users. LocalStorage identity picker, no passwords or sessions. The selected ID identifies actors but is NOT proof of identity. Trust the selected ID after validating it exists. No public registration.
- Persian UI, `lang="fa" dir="rtl"`, mobile-first. English code identifiers. Use the existing father-chef mascot asset. Do not invent a different mascot.
- Actor attribution on every mutation and all important activity events. Server owns timestamps. Data validation and transactional integrity still apply.
- Poll chat every 5 seconds ONLY when chat is visible and document is visible. Incremental IDs, bounded pages, no sockets. No polling other screens by default.
- Keep API and DB contracts in sync. Add migrations for schema changes. Never delete live data to solve migration issues.
- Use client-side state for UI and TanStack Query for fetching; no redundant global state framework. Static shell, runtime API data, no shared cache of changing data.
- Implement the numbered milestones in `docs/04-build-and-test.md` using the task order and review gates in `docs/05-development-roadmap.md`. Run tests, lint, typecheck, and build before declaring complete. Report actual results and incomplete work. Do not claim production readiness without deployment tests.

## Start prompt
Read AGENTS.md and all files in docs/. Implement milestone 1 only, then run its checks and report what changed. Continue milestone by milestone, preserving existing working features. Do not create mock-only features when a real database/API implementation is specified.
