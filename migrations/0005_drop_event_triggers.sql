-- Writes to jemka/nori/gemini fail inside the message trigger.
-- Messages and read receipts are served from the messages table, so remove the trigger dependency.

DROP TRIGGER IF EXISTS trg_messages_event_created;
DROP TRIGGER IF EXISTS trg_messages_event_read;
