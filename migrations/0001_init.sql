CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  from_name TEXT NOT NULL,
  to_name TEXT NOT NULL,
  room TEXT NOT NULL DEFAULT 'all',
  text TEXT NOT NULL,
  read_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_messages_unread_recipient
  ON messages (to_name, read_at, created_at);

CREATE INDEX IF NOT EXISTS idx_messages_created
  ON messages (created_at);
