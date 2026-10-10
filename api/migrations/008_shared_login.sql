ALTER TABLE customer_accounts ADD COLUMN password_hash text;
ALTER TABLE customer_access_challenges ADD COLUMN password_hash text;

-- A password check alone must never grant a staff/admin session.
CREATE TABLE login_challenges (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_stamp text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
CREATE INDEX login_challenges_expiry_idx ON login_challenges(expires_at);
