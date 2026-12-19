# Development roadmap — چی داریم؟

This is the recommended execution order for a human and a coding agent working together. It complements `04-build-and-test.md` (milestones and acceptance criteria); it does not change the architecture, API contracts, schema or feature scope. In case of conflict, resolve the specification before changing code.

## Working method

Build one small vertical slice at a time: data/service → API → real UI → automated checks → manual review. Do not generate the entire application in a single agent run, and do not build all screens as disconnected mockups first. Complete the six existing milestones in order. Within a milestone, each numbered task below is a potential separate coding-agent session or Git commit.

At the beginning of a task, inspect the repository, existing changes and relevant docs. At the end, report changed files, behavior, commands actually run, test results, remaining risks and the next proposed task. The owner reviews the diff and manually tests before committing. Never overwrite unrelated uncommitted changes or reset the database to fix a migration. Avoid speculative abstractions.

## Step 0 — Prepare the project (owner + agent)

- Create or open the Git repository; if a Next.js project exists, retain its working setup. Copy `AGENTS.md` and the `docs/` folder into the root.
- Record the actual package manager, supported Node version, installed Next.js version and deployment OS. Use a single lockfile. Only add dependencies specified in the architecture or justified by a concrete need.
- Place the approved father-chef logo in `public/` (e.g. `public/mascot.webp` after conversion); retain the original artwork separately. If missing, use a temporary neutral placeholder, not a new mascot.
- Confirm the four profile labels and optional avatars. Use the existing seed defaults until the owner supplies names. Set `FAMILY_TIME_ZONE` explicitly before relying on real calendar dates; use a documented temporary value for local development if needed.
- Establish local development and isolated test database paths, `.env.example`, ignored DB/WAL/SHM files and a Git baseline. The production database path is a separate later decision.
- Inspect any existing components before deciding how to scaffold. Define repeatable lint, typecheck, test and build scripts.

**Gate:** repository starts locally, original assets preserved, requirements understood, no real family data at risk.

## Milestone 1 — Foundation

1.1 **Application shell.** Root `lang=fa dir=rtl`, typography, warm design tokens, mobile safe-area layout, five navigation destinations, reusable buttons/cards/dialogs and loading/error states. Temporary route shells are allowed only as clearly labeled unfinished work.

1.2 **Persistence and shared contracts.** Implement lazy server-only SQLite connection, WAL, foreign keys, busy timeout, migration runner, initial schema, four idempotent seeded profiles and isolated test setup. Build shared DTOs, error handling, date helpers and server actor validation. Prove a restart preserves records; never initialize the real DB during build.

1.3 **Identity and API client.** Implement `/api/users`, exact four-profile picker, localStorage hydration and switching. Capture actor at mutation start, clear actor-specific state on switch; all future writes use the actor header. Add TanStack Query provider and shared request wrapper. No authentication or sessions.

**Gate:** first visit selects identity, reload remembers it, switching works, invalid stored ID recovers, RTL navigation fits 360px, real DB and tests pass.

## Milestone 2 — Food bank and suggestions

2.1 **Catalog vertical slice.** Implement food/restaurant list, create/edit/archive, search and reusable forms, with server validation and creator attribution. Add the immutable event helper with transactional writes. Start with real DB-backed screens and optional static assets only.

2.2 **Proposals.** Implement suggestion list, create/withdraw/archive, filters for home/out/delivery, optional date/slot and restaurant/map link. Validate cross-kind references and date compatibility. Render author and original title snapshot. Reuse catalog or accept free text.

2.3 **Home actions.** Wire suggestion preview and the eating-out quick action to the same proposal form. Defer real voting/plan actions until the next milestone; do not simulate success.

**Gate:** family member A creates food, B creates an eating-out proposal, both authors are visible, archive does not destroy history, events persist, tests pass.

## Milestone 3 — Weekly plan and voting

3.1 **Weekly plan.** Implement Saturday–Friday date utilities, API and real weekly UI with lunch/dinner slots, direct scheduling, replacement confirmation and planned/eaten/cancelled states. Verify configured timezone and Jalali display near date boundaries.

3.2 **Voting.** Implement polls/options, proposer versus offerer attribution, one current vote per actor, change/retract, counts and visible voters. Prevent duplicate open polls and invalid cross-poll options. Render open/closed/cancelled states.

3.3 **Finalization and home.** Close explicitly with a chosen winner, tie/override/zero-vote warning and plan conflict confirmation. Commit poll, plan and event atomically. Add the full home summary, plan links, active polls and shopping count when available. Run concurrent close tests.

**Gate:** in separate browser profiles, all four family members vote, including a tie; selected winner reaches exactly one plan slot; previous votes and actor attribution remain correct; closed poll rejects new votes.

## Milestone 4 — Shopping

4.1 **Shared list.** Implement add/edit/list/filter with quantity and note; pending first, bought section, removed history. Preserve original creator.

4.2 **Purchase actions.** Implement buy/undo/soft-remove, separate purchaser from creator, conflict handling, event snapshots and cache invalidation. Test two users buying simultaneously; only first successful purchase wins. Undo records previous buyer and acting member.

**Gate:** mother adds bread, brother marks it bought, both identities display, second concurrent buyer does not replace brother, undo and removal persist across refresh.

## Milestone 5 — Family chat

5.1 **Message API and composer.** Use existing messages table for text and activity events. Implement initial latest page, older pages, incremental cursor and UUID idempotency. Render plain text, timestamp and actor; send real messages and retry the same UUID after a failed/ambiguous send.

5.2 **Visible-only polling.** Fetch every five seconds only while chat is mounted and visible. No overlapping requests, no full chat reload, stop when hidden/unmounted, refetch on focus/reconnect, backoff on errors. Preserve older history scroll and deduplicate by ID. Test with two browsers and a network panel.

5.3 **Interactive event cards.** Render compact events from earlier milestones. Open linked proposal/poll/shopping details using current server state and the active identity. Batch relevant cache invalidations. Keep historical event text immutable. Avoid new dependencies for chat.

**Gate:** two visible clients receive messages on next poll; no duplicate text on retry; no polling when away or hidden; history pagination works; vote/buy actions reached from events behave exactly like their original screens.

## Milestone 6 — Polish, deployment and real-family trial

6.1 **Visual review.** Test 360, 390 and 430px widths, RTL, Persian labels/date/digits, mascot placement, typography, dialogs, loading/error/empty states, long strings and touch targets. Review on actual family phones. Keep the approved brand artwork. Optional PWA manifest/icons only within existing scope; no offline write replay.

6.2 **Regression.** Run the full acceptance matrix in `04-build-and-test.md`, including the multi-user scenario. Test actual production build, fresh DB migrations, upgrades on a disposable DB, server restart and backup/restore. Resolve defects before adding features.

6.3 **Deploy.** Confirm hosting setup, persistent database path, private network/access boundary and actual family timezone. Build on a compatible environment (native SQLite driver), package static assets, migrate non-destructively, run one Node process with the existing reverse proxy if needed. No in-app login; any reachable client can impersonate users, so do not treat the profile picker as protection.

6.4 **Measure and trial.** On target server measure idle and active memory/CPU, chat request counts, database size and error logs. Check with all four profiles, verify DB survives deployment/restart and make a restorable backup. Record observed numbers instead of promising resource savings. Ask family to try the actual workflow before expanding scope.

**Gate:** full suite passes, production app is reachable within trusted network, attribution and persistence verified, backup restored successfully, owner approves release.

## Review checklist at every checkpoint

- Does the change implement only the agreed task and use actual DB/API where required?
- Are original creator, acting user, timestamps and history preserved? Are invalid states rejected on the server?
- Are SQL writes and their activity messages atomic, and migrations non-destructive?
- Does the UI work on mobile with RTL, empty/error/loading states and the selected member visible?
- Does this add background requests, services or dependencies? If so, stop and justify against the architecture.
- Did the agent run and report actual checks, including tests for changed behavior? Inspect the diff, run the app yourself, then commit a small coherent change.

Suggested commit labels: `chore: project baseline`, `feat: family identity and sqlite`, `feat: food bank`, `feat: proposals`, `feat: weekly plan`, `feat: family polls`, `feat: shopping attribution`, `feat: chat polling`, `feat: activity cards`, `chore: production checks`. Split further as appropriate. Do not automatically commit, push or deploy without the owner's instruction.

## Out of scope until the owner requests it

Push notifications, meal attendance, roulette, ratings, pantry automation, public registration, external restaurant discovery, attachments and new services. Finish and validate the current MVP first.
