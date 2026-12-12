-- Bind each WebSocket ticket to the server-resolved participant.
ALTER TABLE ws_tickets ADD COLUMN participant TEXT;
CREATE INDEX IF NOT EXISTS idx_ws_tickets_participant ON ws_tickets (participant, expires_at);
