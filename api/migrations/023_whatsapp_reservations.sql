ALTER TABLE checkout_sessions
  ADD COLUMN channel text NOT NULL DEFAULT 'gateway' CHECK (channel IN ('gateway','whatsapp'));

CREATE INDEX checkout_whatsapp_pending_idx ON checkout_sessions(created_at DESC, id)
  WHERE channel='whatsapp' AND status='pending';
