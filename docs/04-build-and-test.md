# Implementation plan and acceptance tests

Work in small milestones. Start with existing Next.js project if present; otherwise scaffold App Router + TS + Tailwind. Do not overwrite assets or existing working features. Keep migrations, contracts and docs aligned. After every milestone run typecheck/lint/tests and report results.

## Milestones
1. Foundation: Next.js shell, RTL design tokens, mobile navigation, identity picker and localStorage persistence, four seeded users, SQLite lazy connection/migration runner, `/api/users`, error helpers and API client. Verify refresh/switch, database persistence and invalid actor behavior. Use real database, not mock state.
2. Bank + proposals: foods/restaurants CRUD (archive, not hard delete), suggestion list and forms including out/delivery, attribution. Add activity event storage/helper now; no need to finish chat UI yet.
3. Plan + voting: plan date utilities/weekly UI and API, polls/options/votes/close/cancel, transactional finalization, home summary. Implement tested state transitions before styling details.
4. Shopping: shared list, buy/undo/remove/edit, attribution, concurrency checks, event integration.
5. Chat: message API and deduplication, 5-second visible-only incremental polling, pagination, event cards linking to poll/suggestion/shopping, cache invalidation and error/reconnect handling.
6. Polish/deploy: mascot asset, Persian labels and date formatting, responsive/a11y, manifest/icons if desired, build/standalone packaging, production DB path, backup/restore smoke test. Keep optional feature scope out.

## Testing strategy
Use a temporary SQLite database per test suite; execute actual migrations. Test service functions with real SQLite, API validation with route tests, UI with browser tests (Playwright or existing framework). Separate DB fixtures from production; no destructive test commands against live path. Use Node-compatible test tools; pin versions. Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (define scripts as needed; use eslint directly if Next version lacks next lint).

| Area | Acceptance criterion |
|---|---|
| Identity | First visit shows exactly 4 choices; refresh retains choice; switch changes future actor only; invalid localStorage resets picker |
| Actor | Missing/invalid actor rejected for writes; valid actor can use all actions; timestamps server-owned; no auth/session dependencies |
| Bank | Add/edit/archive food and restaurant; existing referenced proposals remain readable; creator preserved |
| Suggestion | All three kinds accepted; invalid cross-kind reference rejected; dated suggestion requires both date/slot; visible author |
| Poll | 2–8 valid options; duplicate open poll rejected; add option and creator/offerer shown |
| Vote | One vote per member; change replaces not increments; revoke works; wrong-poll option rejected; count never above 4 |
| Close | Winner must be in poll; tie explicit; plan and event committed atomically; existing plan conflict does not close poll; simultaneous close only one wins |
| Plan | One entry per slot; Saturday–Friday in configured timezone; Gregorian API dates and Jalali display agree near midnight; eaten not overwritten silently |
| Shopping | A adds, B buys, original creator stays A; C attempts concurrent buy gets conflict; undo records previous buyer and actor; soft delete survives history |
| Chat | New text visible on another visible client within next poll under normal network; duplicate UUID not duplicated; page back without gaps; event snapshots show correct actors |
| Polling | Fake timers/browser network prove request every 5s while visible chat, zero when hidden or another route; no overlap, cleanup on unmount, immediate focus/reconnect |
| Failure | Failed writes preserve prior DB state, no orphan activity events; busy returns 503; client shows retry/refresh, no false success |
| UI | Mobile 360px no horizontal overflow; RTL correct; keyboard navigation, safe area, long Persian strings wrap; current actor always evident |
| Persistence | Restart server preserves database; rebuild doesn't reset; backup opens and passes integrity check; static assets load in production |

## Example multi-user end-to-end scenario
1. Mother selects مامان, adds «نان» to shopping, proposes «قورمه‌سبزی».
2. Brother selects عرشیا on different browser, marks bread bought and proposes eating pizza out.
3. User opens dinner poll with both proposals, votes pizza; father votes home food; mother votes home; brother votes pizza. UI shows 2–2, four distinct voters.
4. Father explicitly chooses home option after tie warning. Closed poll and dinner plan appear together; one event records father as closer; no additional votes accepted.
5. Open chat in two browsers. Both see timeline of all actions; send text and retry same clientId; exactly one message. Switch profile on one browser and send another; actor correct. Hide chat and check requests stop. Reopen, catch up incrementally.
6. Restart application, ensure plan, bought item, votes, messages and user identities remain.

## Definition of done
All MVP screens use real APIs and persistent DB, user attribution is correct, no fake authentication, no extra runtime services, all integrity/error tests pass, actual production build starts and assets load, and backup instructions are verified. No claim of resource benchmark until measured on target server. User must provide actual family names/avatars if desired, approved mascot file, family timezone, server environment/path, and private network access arrangement before deployment; placeholders may be used for development only.
