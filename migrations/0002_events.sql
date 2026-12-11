-- Durable event log for realtime delivery and cursor-based recovery.
-- Migration 0001 is intentionally left unchanged.

CREATE TABLE IF NOT EXISTS message_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id TEXT NOT NULL,
  room TEXT NOT NULL CHECK (room IN ('all', 'ari')),
  kind TEXT NOT NULL CHECK (kind IN ('message.created', 'message.read')),
  created_at TEXT NOT NULL,
  read_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_message_events_seq ON message_events (seq);
CREATE INDEX IF NOT EXISTS idx_message_events_message_kind ON message_events (message_id, kind, seq);

CREATE TABLE IF NOT EXISTS ws_tickets (
  token_hash TEXT PRIMARY KEY,
  room TEXT NOT NULL CHECK (room IN ('all', 'ari')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_ws_tickets_expiry ON ws_tickets (expires_at);

CREATE TRIGGER IF NOT EXISTS trg_messages_event_created
AFTER INSERT ON messages
BEGIN
  INSERT INTO message_events (message_id, room, kind, created_at, read_at)
  VALUES (NEW.id, NEW.room, 'message.created', NEW.created_at, NULL);
END;

CREATE TRIGGER IF NOT EXISTS trg_messages_event_read
AFTER UPDATE OF read_at ON messages
WHEN OLD.read_at IS NULL AND NEW.read_at IS NOT NULL
BEGIN
  INSERT INTO message_events (message_id, room, kind, created_at, read_at)
  VALUES (NEW.id, NEW.room, 'message.read', NEW.read_at, NEW.read_at);
END;
