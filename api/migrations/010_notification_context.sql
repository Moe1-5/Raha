ALTER TABLE email_outbox ADD COLUMN booking_id uuid REFERENCES bookings(id) ON DELETE SET NULL;
ALTER TABLE email_outbox ADD COLUMN support_thread_id uuid REFERENCES support_threads(id) ON DELETE SET NULL;

-- Recover context for existing confirmation/support notices without opening email bodies.
UPDATE email_outbox e SET booking_id=b.id
FROM bookings b
WHERE e.kind='booking_confirmation' AND e.deduplication_key='booking_confirmation:' || b.id::text;

UPDATE email_outbox e SET booking_id=t.booking_id,support_thread_id=t.id
FROM support_messages m JOIN support_threads t ON t.id=m.thread_id
WHERE e.kind='support_reply' AND e.deduplication_key='support_reply:' || m.id::text;
