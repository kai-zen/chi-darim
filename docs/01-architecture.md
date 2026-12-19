# Architecture — چی داریم؟

## Goal and scope
A small private family PWA-style web app used by father (primary cook), mother, user and brother to plan lunch/dinner, suggest food, vote, propose eating out or delivery, manage groceries and chat. Optimize for low idle server usage, simple maintenance and friendly UX. One household only. No account system or multi-tenancy. No payments, external restaurant discovery, AI, pantry tracking or push service in MVP. Installability (manifest/icons) is desirable; offline mutations and push are optional later.

## Stack
- Next.js App Router, TypeScript, React, Tailwind CSS, Lucide icons, TanStack Query, Zod for server input validation.
- better-sqlite3 and explicit SQL migrations, no ORM required. If the existing project uses Drizzle, use its SQLite adapter consistently instead of duplicating data layers.
- A single self-hosted Node.js runtime and local persistent SQLite file. Use a currently supported Node/Next combination and lock dependencies. Verify native driver installation on the deployment OS/architecture. Avoid edge runtime and static export for API routes.
- One Next.js production build, `output: 'standalone'` if desired; serve precompressed static assets. Reverse proxy / HTTPS through existing infrastructure. No extra service solely for this app.

```mermaid
flowchart TD
  A[Four family phones / browsers] --> B[Next.js App Router UI]
  B --> C[Same-origin API Route Handlers]
  C --> D[Domain services / transactions]
  D --> E[(SQLite on persistent disk)]
  B --> F[LocalStorage: selected user ID]
  B --> G[Static mascot and icons]
```

## Project organization
```text
src/
  app/
    layout.tsx               # Persian root, query provider
    page.tsx                 # Home
    plan/page.tsx
    bank/page.tsx
    shopping/page.tsx
    chat/page.tsx
    api/.../route.ts         # Request parsing, validation, status responses
    manifest.ts              # Optional installable experience
  components/                # Navigation, identity picker, cards, dialogs
  features/                  # home, plan, proposals, polls, bank, shopping, chat
  lib/
    client/                  # identity, API wrapper, query keys, visibility hook
    server/                  # db singleton, migration runner, validation, services
    shared/                  # DTO types, date helpers, enums
migrations/001_initial.sql   # Copy reference schema.sql
public/                      # mascot.webp, icons, local fonts (licensed)
```

Server modules must be server-only; no SQLite imports in client components. Route handlers call services directly, services own queries and transactions. Static shell can be prerendered; fetch dynamic data client-side. Do not initialize a production DB during `next build`. Use lazy connection creation and explicit migrations at deployment/startup. Do not use Next server actions in parallel with the specified API mutations.

## Identity (not authentication)
On first visit show a fullscreen picker: «شما کی هستید؟» with 4 avatars. Store numeric ID as a string under `chi-darim:user-id:v1` in localStorage. Read after hydration; show a neutral loading shell to avoid mismatch. GET /api/users returns the four seeded records; invalid/missing identity shows picker. Display active name/avatar in header; «تغییر کاربر» switches instantly. No logout necessary, but switching is always available. Clear user-specific UI state and cached queries on switch; capture actor ID at mutation initiation so switching mid-request does not relabel an action. For each write API send `X-Actor-Id: 1` (or selected ID); API verifies valid existing ID and uses it, never accepts a conflicting createdBy in body. Reads do not require identity server-side. All users have equal capabilities; father gets chef-themed UI, not exclusive security privileges. User can deliberately impersonate others, as requested. This is safe only within a trusted audience: anyone who can reach the app can read/modify family data. Prefer home LAN/private VPN or existing access-restricted proxy; no in-app auth, do not expose publicly assuming obscurity protects it.

## Data, dates, caching
Store timestamps as UTC ISO strings created on server. Store meal dates as Gregorian YYYY-MM-DD date-only strings; interpret in one configured family IANA time zone (`FAMILY_TIME_ZONE`, e.g. Asia/Tehran if appropriate, not an assumed location). Display Jalali dates with Intl Persian calendar, Saturday–Friday weeks. Never parse date-only strings as UTC instants to determine local dates. Client and server use same family zone; no automatic timezone detection for planning. Store optional proposed time as local HH:mm. Display Persian digits where appropriate, keep API values ASCII. Validate real dates, enums, lengths, references and state transitions. GET API responses `Cache-Control: no-store`; query cache in browser only. Use cache invalidation after writes and refetch on focus/reconnect, no background polling outside chat. Food bank can have longer client stale time (e.g. 5 minutes).

## Chat and load
Latest 30 messages on entry, then GET /api/messages?afterId=N&limit=100 every 5 seconds while chat route AND document visible. Fetch on focus/reconnect immediately; pause when hidden/unmounted, never allow overlapping requests, abort on unmount where supported. Drain additional pages immediately when hasMore is true, cursor from last processed message. Older messages via beforeId (30/page). Sort ascending by monotonic message ID, deduplicate IDs; preserve scroll position when prepending. Text send immediately, use client-generated UUID and server unique (user_id,client_id) to prevent duplicate sends on retry. For event cards, fetch current entity status on opening/focus or poll refresh; historical event content stays immutable. No unread badge polling elsewhere in MVP. Max 4 visible clients = 48 GET/minute (2,880/hour) while all keep chat open; otherwise zero chat polling. Use visibility events and backoff (10s, 20s, max 60s) on errors. No cron, socket, SSE, background worker, Redis. Keep polling payload tiny; no full chat reload.

## SQLite operational rules
Enable foreign_keys and busy_timeout=5000 on every connection; WAL on local disk. Keep one lazy connection per Node process, reuse across requests, guard dev hot reload. Keep transactions short, no network/await inside transaction. Use immediate transactions for read-check-write operations (close poll, mark purchased, adding options). Map SQLITE_BUSY to retryable 503; no indefinite retries. Use AUTOINCREMENT message IDs so cursor never regresses on deletion. Do not run multiple replicas or use ephemeral/serverless FS. Use migration version table and explicit migration command. Database path env `DATABASE_PATH` outside repo/build e.g. `/var/lib/chi-darim/family.sqlite`; directory writable. Exclude DB, -wal and -shm from git. Use SQLite online backup API (or VACUUM INTO to fresh path) rather than copying live DB alone. Test restore. Log errors without chat body; keep logs bounded.

## Deployment
Build off-server if possible using compatible OS/architecture and Node ABI. For standalone copy `public` and `.next/static` into `.next/standalone` as documented by Next, then run `node server.js` in that directory with persistent DB env. Alternatively `next start`. Bind localhost behind existing proxy (or private network). Run migrations before start; no destructive seed. Use service restart policy (systemd or existing Docker setup). Optional PWA manifest/icons; no offline write replay, stale data marked clearly. No guaranteed background notification in MVP.

## Reference documentation
- https://nextjs.org/docs/app/getting-started/route-handlers
- https://nextjs.org/docs/app/api-reference/config/next-config-js/output
- https://nextjs.org/docs/app/api-reference/config/next-config-js/serverExternalPackages
- https://www.sqlite.org/wal.html
