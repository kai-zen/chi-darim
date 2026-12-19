ALTER TABLE users ADD COLUMN last_read_message_id INTEGER NOT NULL DEFAULT 0;

-- There was no read tracking before this migration. Start at the current end.
UPDATE users SET last_read_message_id = COALESCE((SELECT MAX(id) FROM messages), 0);

CREATE INDEX unread_text_idx ON messages(id, user_id) WHERE kind = 'text';
