-- Add delivered events, deduplicate the journal, and enforce one event per message/kind.
CREATE TABLE message_events_v2 (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id TEXT NOT NULL,
  room TEXT NOT NULL CHECK (room IN ('all', 'ari', 'jemka', 'nori', 'gemini')),
  kind TEXT NOT NULL CHECK (kind IN ('message.created', 'message.delivered', 'message.read')),
  created_at TEXT NOT NULL,
  read_at TEXT
);

INSERT OR IGNORE INTO message_events_v2 (message_id, room, kind, created_at, read_at)
SELECT message_id, room, kind, created_at, read_at
FROM message_events
ORDER BY seq ASC;

INSERT OR IGNORE INTO message_events_v2 (message_id, room, kind, created_at, read_at)
SELECT id, room, 'message.delivered', delivered_at, NULL
FROM messages
WHERE delivered_at IS NOT NULL;

DROP TABLE message_events;
ALTER TABLE message_events_v2 RENAME TO message_events;

CREATE INDEX IF NOT EXISTS idx_message_events_seq ON message_events (seq);
CREATE UNIQUE INDEX IF NOT EXISTS idx_message_events_unique
  ON message_events (message_id, kind);
CREATE INDEX IF NOT EXISTS idx_message_events_room_seq
  ON message_events (room, seq);

CREATE TRIGGER IF NOT EXISTS trg_messages_event_created
AFTER INSERT ON messages
BEGIN
  INSERT OR IGNORE INTO message_events (message_id, room, kind, created_at, read_at)
  VALUES (NEW.id, NEW.room, 'message.created', NEW.created_at, NULL);
END;

CREATE TRIGGER IF NOT EXISTS trg_messages_event_delivered
AFTER UPDATE OF delivered_at ON messages
WHEN OLD.delivered_at IS NULL AND NEW.delivered_at IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO message_events (message_id, room, kind, created_at, read_at)
  VALUES (NEW.id, NEW.room, 'message.delivered', NEW.delivered_at, NULL);
END;

CREATE TRIGGER IF NOT EXISTS trg_messages_event_read
AFTER UPDATE OF read_at ON messages
WHEN OLD.read_at IS NULL AND NEW.read_at IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO message_events (message_id, room, kind, created_at, read_at)
  VALUES (NEW.id, NEW.room, 'message.read', NEW.read_at, NEW.read_at);
END;
