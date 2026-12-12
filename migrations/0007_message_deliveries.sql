-- Delivery acknowledgements are keyed by the server-resolved recipient.
CREATE TABLE IF NOT EXISTS message_deliveries (
  message_id TEXT NOT NULL,
  participant TEXT NOT NULL,
  delivered_at TEXT NOT NULL,
  PRIMARY KEY (message_id, participant)
);
CREATE INDEX IF NOT EXISTS idx_message_deliveries_participant
  ON message_deliveries (participant, delivered_at);
