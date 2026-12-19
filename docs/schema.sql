-- Reference migration 001. Apply once to a new database; manage future changes as migrations.
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
BEGIN;
CREATE TABLE users (
 id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 4), name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('father','mother','son','brother')), avatar_key TEXT NOT NULL
);
INSERT INTO users VALUES (1,'بابا','father','father'),(2,'مامان','mother','mother'),(3,'علی','son','son'),(4,'عرشیا','brother','brother');
CREATE TABLE foods (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE UNIQUE, description TEXT, image_path TEXT, archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)), created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE restaurants (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, location_url TEXT, description TEXT, archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)), created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- A reusable proposal; a suggestion is an unscheduled proposal. Offers appear as poll options.
CREATE TABLE proposals (
 id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK(kind IN ('home','out','delivery')), food_id INTEGER REFERENCES foods(id), restaurant_id INTEGER REFERENCES restaurants(id), title TEXT NOT NULL, note TEXT, location_url TEXT, proposed_date TEXT, proposed_slot TEXT CHECK(proposed_slot IN ('lunch','dinner')), proposed_time TEXT, created_by INTEGER NOT NULL REFERENCES users(id), state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','withdrawn','archived')), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 CHECK((kind='home' AND restaurant_id IS NULL) OR (kind IN ('out','delivery') AND food_id IS NULL)), CHECK((proposed_date IS NULL)=(proposed_slot IS NULL))
);
CREATE TABLE polls (
 id INTEGER PRIMARY KEY AUTOINCREMENT, meal_date TEXT NOT NULL, meal_slot TEXT NOT NULL CHECK(meal_slot IN ('lunch','dinner')), state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','closed','cancelled')), created_by INTEGER NOT NULL REFERENCES users(id), closed_by INTEGER REFERENCES users(id), closed_at TEXT, winning_option_id INTEGER, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 FOREIGN KEY(id,winning_option_id) REFERENCES poll_options(poll_id,id),
 CHECK((state='open' AND closed_by IS NULL AND closed_at IS NULL AND winning_option_id IS NULL) OR (state='closed' AND closed_by IS NOT NULL AND closed_at IS NOT NULL AND winning_option_id IS NOT NULL) OR (state='cancelled' AND closed_by IS NOT NULL AND closed_at IS NOT NULL AND winning_option_id IS NULL))
);
CREATE UNIQUE INDEX one_open_poll_per_slot ON polls(meal_date,meal_slot) WHERE state='open';
CREATE TABLE poll_options (
 id INTEGER PRIMARY KEY AUTOINCREMENT, poll_id INTEGER NOT NULL REFERENCES polls(id), proposal_id INTEGER NOT NULL REFERENCES proposals(id), added_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(poll_id,proposal_id), UNIQUE(poll_id,id)
);
CREATE TABLE votes (
 poll_id INTEGER NOT NULL REFERENCES polls(id), user_id INTEGER NOT NULL REFERENCES users(id), option_id INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY(poll_id,user_id), FOREIGN KEY(poll_id,option_id) REFERENCES poll_options(poll_id,id)
);
CREATE TABLE meal_plan (
 id INTEGER PRIMARY KEY AUTOINCREMENT, meal_date TEXT NOT NULL, meal_slot TEXT NOT NULL CHECK(meal_slot IN ('lunch','dinner')), proposal_id INTEGER NOT NULL REFERENCES proposals(id), source_poll_id INTEGER UNIQUE REFERENCES polls(id), state TEXT NOT NULL DEFAULT 'planned' CHECK(state IN ('planned','eaten','cancelled')), created_by INTEGER NOT NULL REFERENCES users(id), updated_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(meal_date,meal_slot)
);
CREATE TABLE shopping_items (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, quantity TEXT, note TEXT, created_by INTEGER NOT NULL REFERENCES users(id), bought_by INTEGER REFERENCES users(id), bought_at TEXT, removed_by INTEGER REFERENCES users(id), removed_at TEXT, updated_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), CHECK((bought_by IS NULL)=(bought_at IS NULL)), CHECK((removed_by IS NULL)=(removed_at IS NULL))
);
-- A single chat/activity stream. System messages have an actor, immutable event snapshot, and optional target.
CREATE TABLE messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL CHECK(kind IN ('text','event')), body TEXT NOT NULL, event_type TEXT, target_type TEXT, target_id INTEGER, client_id TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(user_id,client_id), CHECK((kind='text' AND event_type IS NULL AND target_type IS NULL AND target_id IS NULL AND client_id IS NOT NULL) OR (kind='event' AND event_type IS NOT NULL AND client_id IS NULL)), CHECK((target_type IS NULL)=(target_id IS NULL))
);
CREATE INDEX proposals_state_idx ON proposals(state,created_at);
CREATE INDEX polls_slot_idx ON polls(meal_date,meal_slot);
CREATE INDEX votes_option_idx ON votes(poll_id,option_id);
CREATE INDEX plan_date_idx ON meal_plan(meal_date);
CREATE INDEX shopping_state_idx ON shopping_items(removed_at,bought_at,id);
COMMIT;
