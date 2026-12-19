# Database and API contract

`schema.sql` is the authoritative initial SQLite schema. Names in the DB are snake_case; JSON uses camelCase. IDs are integer except clientId UUID. All timestamps UTC ISO strings; dates date-only Gregorian. Use the same DTO types in server and client. Never expose raw SQL errors.

## Tables and relationships

| Table | Responsibility | Main relationships |
|---|---|---|
| users | Four fixed identities, seeded once | 1:N to all actor records |
| foods | Reusable homemade food catalog | 1:N proposals |
| restaurants | Optional reusable restaurant catalog | 1:N proposals |
| proposals | Food/out/delivery suggestion and reusable offer | N:1 optional food or restaurant; N:1 creator |
| polls | Voting for one date and lunch/dinner | 1:N poll_options; N:1 creator and closer |
| poll_options | Proposal included in a poll | N:1 poll, proposal, adding user |
| votes | One current selection per member per poll | Composite PK poll_id,user_id; option must belong to poll |
| meal_plan | One selected meal per date/slot, including history | N:1 proposal; optional unique originating poll |
| shopping_items | Shared list with creator, purchaser, remover | N:1 users for every actor |
| messages | Text and immutable activity events, one family stream | N:1 user; optional polymorphic target |

```mermaid
erDiagram
 USERS ||--o{ FOODS : creates
 USERS ||--o{ RESTAURANTS : creates
 USERS ||--o{ PROPOSALS : proposes
 FOODS o|--o{ PROPOSALS : references
 RESTAURANTS o|--o{ PROPOSALS : references
 USERS ||--o{ POLLS : opens
 POLLS ||--o{ POLL_OPTIONS : contains
 PROPOSALS ||--o{ POLL_OPTIONS : offered_as
 POLLS ||--o{ VOTES : receives
 USERS ||--o{ VOTES : casts
 POLL_OPTIONS ||--o{ VOTES : selected
 PROPOSALS ||--o{ MEAL_PLAN : schedules
 POLLS o|--o| MEAL_PLAN : originates
 USERS ||--o{ SHOPPING_ITEMS : adds_or_buys
 USERS ||--o{ MESSAGES : authors_or_acts
```

All user FKs refer to fixed users; never delete users. No cascade deletion of historical rows. Food/restaurant archive hides them from future pickers but existing proposals remain readable. Proposal title is a snapshot, not dynamically replaced by bank edits. No editing proposal kind/title after creation in MVP; withdraw and recreate instead (existing poll/plan references remain valid). Do not withdraw an option from an open poll; cancel poll if needed. No hard delete of proposals, plans, polls, messages or shopping history in MVP. Shop removal uses removed_at/by. Votes can be withdrawn before closing; event history records vote changes. Messages' target is intentionally polymorphic (not a SQL FK); create only valid target references from services and tolerate unavailable targets on old events.

## API conventions
- All routes under `/api`, JSON; GET responses no-store. Mutations use `X-Actor-Id` header. Never infer actor from another entity. Reject an unknown/noninteger ID with 400. This is attribution, not auth.
- Success `{ "data": ... }`; list pages `{ "data": [...], "page": { "hasMore": true, "nextCursor": 123 } }`; errors `{ "error": { "code": "POLL_CLOSED", "message": "..." } }`. 200 read/update, 201 create, 400 malformed input, 404 missing entity, 409 invalid state/conflict, 503 temporary DB busy. Map to Persian user-friendly client messages. All times server-generated.
- Zod schemas reject unknown body fields, trim strings, require nonempty title/name, cap titles at 120 chars, notes 500, chat 2000, quantity 60. URLs http/https only (render safe external links; do not fetch arbitrary URLs server-side). Parameterized SQL. Normalize Persian/Arabic variants (ی/ي, ک/ك) for food search and duplicate detection, retain display names. Validate dates and slot compatibility; max page size 100. No HTML rendering from input.
- Every successful important mutation and its activity event share one DB transaction. Idempotent no-op operations should not create repeated events. UI disables submit while pending; text send has explicit idempotency key. For other ambiguous network failures refetch before retrying create. Do not retry POST automatically.

## Endpoints
| Method & path | Request / behavior |
|---|---|
| GET /users | Seeded four profiles |
| GET /home?date=YYYY-MM-DD | Today's plan, open polls for today and upcoming, active recent proposals, shopping pending count; cap preview lists at 10 |
| GET /foods?q=&includeArchived=false | Food catalog (bounded pages; default 50) |
| POST /foods | name, description?, imagePath? (known static asset only) |
| PATCH /foods/:id | name?, description?, archived?, imagePath? |
| GET /restaurants?q=&includeArchived=false | Restaurant catalog, bounded pages |
| POST /restaurants | name, locationUrl?, description? |
| PATCH /restaurants/:id | name?, locationUrl?, description?, archived? |
| GET /proposals?state=active&kind=&beforeId=&limit= | Suggestion list, newest first; date filter optional |
| GET /proposals/:id | Current proposal including withdrawn or archived status for activity details |
| POST /proposals | kind, title, foodId?, restaurantId?, note?, locationUrl?, proposedDate?, proposedSlot?, proposedTime? |
| PATCH /proposals/:id | state: withdrawn or archived; prevent changes while referenced in open poll or planned meal |
| GET /polls?from=&to=&state= | Polls by date range (max 31 days) |
| GET /polls/:id | options, counts, voters per option, status, selected winner |
| POST /polls | mealDate, mealSlot, proposalIds (2–8 distinct active proposals) |
| POST /polls/:id/options | proposalId; open poll only; total options max 8 |
| PUT /polls/:id/vote | optionId; upsert one vote for actor |
| DELETE /polls/:id/vote | Withdraw actor vote; open only |
| POST /polls/:id/close | winningOptionId, replaceExistingPlan (default false) |
| POST /polls/:id/cancel | Cancel open poll, retain options/votes |
| GET /plan?from=&to= | Inclusive date range max 31 days, include cancelled/eaten |
| PUT /plan/:date/:slot | proposalId, replaceExistingPlan (default false); direct assignment |
| PATCH /plan/:date/:slot | state: planned/eaten/cancelled; existing entry only |
| GET /shopping?state=pending|bought|removed | Paginated list; default pending; bought newest first |
| GET /shopping/:id | Current item including buyer, creator and removal history for activity details |
| POST /shopping | name, quantity?, note? |
| PATCH /shopping/:id | name?, quantity?, note?; only pending items |
| POST /shopping/:id/buy | No body; actor is buyer; first successful purchase wins |
| POST /shopping/:id/unbuy | No body; clears current purchase and logs actor + previous purchaser |
| DELETE /shopping/:id | Soft remove with actor; repeated remove no-op |
| GET /messages?beforeId=&afterId=&limit= | Exclusive cursors; only one allowed; initial newest 30, return chronological order |
| POST /messages | body, clientId UUID; duplicate same actor+UUID returns existing identical message; different body with same UUID is 409 |

Catalog and suggestion pagination uses stable ID cursors (GET supports `beforeId`, `limit`); shop lists use ID descending for stable pagination, bought timestamp is displayed but not used for cursor ordering. For chat initial/before pages `nextCursor` is smallest ID; after pages largest ID; no results null. Never advance latest cursor on failed request. For `/polls` list and `/plan` restrict range; server default current week if missing. For `/home` select upcoming open polls within next 7 days, excluding past by default. Routes with dynamic path use current Next.js route param conventions. Mutation responses return updated entity and enough nested actor/option data for UI cache invalidation; simplest client invalidates relevant keys. Responses expose IDs and actor display info or resolve against cached user map. No raw database row naming in UI.

## Key state transitions and transactions

### Suggestions and offers
A proposal is either home, out, or delivery. Home may reference a catalog food or free-text title; out/delivery may reference a restaurant or free text. `proposedDate` and `proposedSlot` both present or both absent. Optional proposedTime allowed only when date/slot present. A dated proposal can be used only for matching date/slot, undated proposals reusable. All active suggestions visible in suggestion list; an offer is a proposal attached to a poll, not a duplicate data model. For quick offering a new food create proposal first, then attach it (if poll creation fails, proposal remains in suggestions). Archive/withdraw blocks new use. Reject archived catalog references for new proposals.

### Polls
At most one open poll per date/slot. Multiple closed/cancelled historical polls possible. Anyone can create/offer/vote; UI suggests father as closer but no permissions. The creator of original suggestion and the person adding it to a poll are both stored. Option labels unique per poll by proposal ID; prevent near-duplicate title/type in service/UI where practical. Show live tally when fetched. One vote per actor, changeable, retractable while open. A vote mutation checks poll state + option membership in same immediate transaction. Closing is explicit; no automatic winner at 4 votes. A tied poll shows tie, any user can choose winning option with confirmation. Also allow override of plurality with explicit UI warning. Closing with zero votes is allowed after explicit UI warning. Closing atomically checks open state and winner, checks existing plan, updates poll and upserts plan with selected proposal, and writes event(s). If plan exists with different proposal or source, require replaceExistingPlan=true; never replace an eaten plan without first explicitly reverting it to planned. Cancelled plans can be replaced with confirmation. Concurrent close: second request gets 409; no duplicate plan. Reopening not supported; create a new poll.

### Weekly plan
Direct planning does not require voting. On empty slot create plan. If existing different proposal, require replacement confirmation; same proposal direct re-save is no-op unless state cancelled (confirm). Direct replacement clears source_poll_id; historical closed poll still stores its winner. If an open poll exists for that slot, warn and require user cancel/close it first (service returns 409 on direct planning). Existing plan shows actor who added and last updated. Planned → eaten/cancelled; eaten/cancelled → planned via explicit action, no automatic eaten status. State changes recorded. Meal history can query eaten plan entries later, no additional table. If previously eaten is reset to planned then replaced, old event remains but plan row represents current slot only.

### Shopping
Each item shows creator forever. Quantity free text (e.g. «۲ کیلو»). Pending items can be edited. Buy means actually bought, not reservation. Set bought_by, bought_at, updated_by together only where not bought/removed. Two concurrent purchases: second gets 409 (same actor repeat returns existing result); show original buyer. Unbuy clears current buyer/time, records actor and previous buyer in event; any user may undo. Remove soft-deletes even bought items; show removed history if requested. No automatic combining duplicates (could be intentional); UI suggests existing item before creating. Shopping checkboxes are explicit server actions, rollback optimistic state on failure.

### Chat/activity
Text messages render as plain text with actor name/avatar/time. Activity events use fixed eventType + immutable human-readable Persian body snapshot + optional targetType,targetId. Examples: proposal.created, proposal.withdrawn, poll.created, poll.option_added, vote.cast, vote.changed, vote.removed, poll.closed, poll.cancelled, plan.changed, plan.state_changed, shopping.added, shopping.edited, shopping.bought, shopping.unbought, shopping.removed, food.created, food.updated, restaurant.created, restaurant.updated. Event author is action actor, not a fifth system user. Include target label, actor display name and relevant details in event body; UI can show target card/action by fetching current entity rather than relying on stale snapshot. Catalog edits and votes may be visually compact in feed; keep audit trail. The server alone can create event messages. Use SQL transaction to guarantee no event without mutation or vice versa. Event polling also invalidates relevant cached entities, batched per response. No text editing/deletion/attachments/reactions in MVP. No network request per message for profiles; use shared cached user list.
