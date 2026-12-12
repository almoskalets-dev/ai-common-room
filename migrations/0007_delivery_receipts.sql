-- Delivery receipts and attachment metadata.
ALTER TABLE messages ADD COLUMN delivered_at TEXT;
ALTER TABLE messages ADD COLUMN file_key TEXT;
ALTER TABLE messages ADD COLUMN file_name TEXT;
ALTER TABLE messages ADD COLUMN file_type TEXT;
ALTER TABLE messages ADD COLUMN file_size INTEGER;

CREATE TABLE IF NOT EXISTS message_receipts (
  message_id TEXT NOT NULL,
  participant TEXT NOT NULL,
  delivered_at TEXT,
  read_at TEXT,
  PRIMARY KEY (message_id, participant)
);

INSERT OR IGNORE INTO message_receipts (message_id, participant, delivered_at, read_at)
SELECT id, to_name, read_at, read_at
FROM messages
WHERE read_at IS NOT NULL;

UPDATE messages
SET delivered_at = read_at
WHERE delivered_at IS NULL AND read_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_receipts_participant
  ON message_receipts (participant, delivered_at, read_at);
CREATE INDEX IF NOT EXISTS idx_receipts_message
  ON message_receipts (message_id);
CREATE INDEX IF NOT EXISTS idx_messages_delivered
  ON messages (delivered_at);
