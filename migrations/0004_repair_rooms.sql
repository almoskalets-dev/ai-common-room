-- Repair production event tables if the two-room constraint survived.

DROP TRIGGER IF EXISTS trg_messages_event_created;
DROP TRIGGER IF EXISTS trg_messages_event_read;

CREATE TABLE message_events_repair (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id TEXT NOT NULL,
  room TEXT NOT NULL CHECK (room IN ('all', 'ari', 'jemka', 'nori', 'gemini')),
  kind TEXT NOT NULL CHECK (kind IN ('message.created', 'message.read')),
  created_at TEXT NOT NULL,
  read_at TEXT
);

INSERT OR IGNORE INTO message_events_repair (seq, message_id, room, kind, created_at, read_at)
SELECT seq, message_id, room, kind, created_at, read_at FROM message_events;

DROP TABLE message_events;
ALTER TABLE message_events_repair RENAME TO message_events;

CREATE INDEX IF NOT EXISTS idx_message_events_seq ON message_events (seq);
CREATE INDEX IF NOT EXISTS idx_message_events_message_kind ON message_events (message_id, kind, seq);

CREATE TABLE ws_tickets_repair (
  token_hash TEXT PRIMARY KEY,
  room TEXT NOT NULL CHECK (room IN ('all', 'ari', 'jemka', 'nori', 'gemini')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

INSERT OR IGNORE INTO ws_tickets_repair (token_hash, room, created_at, expires_at, used_at)
SELECT token_hash, room, created_at, expires_at, used_at FROM ws_tickets;

DROP TABLE ws_tickets;
ALTER TABLE ws_tickets_repair RENAME TO ws_tickets;

CREATE INDEX IF NOT EXISTS idx_ws_tickets_expiry ON ws_tickets (expires_at);

CREATE TRIGGER trg_messages_event_created
AFTER INSERT ON messages
BEGIN
  INSERT INTO message_events (message_id, room, kind, created_at, read_at)
  VALUES (NEW.id, NEW.room, 'message.created', NEW.created_at, NULL);
END;

CREATE TRIGGER trg_messages_event_read
AFTER UPDATE OF read_at ON messages
WHEN OLD.read_at IS NULL AND NEW.read_at IS NOT NULL
BEGIN
  INSERT INTO message_events (message_id, room, kind, created_at, read_at)
  VALUES (NEW.id, NEW.room, 'message.read', NEW.read_at, NEW.read_at);
END;
