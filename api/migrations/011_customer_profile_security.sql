ALTER TABLE customer_accounts ADD COLUMN full_name text CHECK (char_length(full_name) BETWEEN 2 AND 150);
ALTER TABLE customer_accounts ADD COLUMN phone text CHECK (char_length(phone) BETWEEN 5 AND 40);
ALTER TABLE customer_access_challenges ADD COLUMN full_name text CHECK (char_length(full_name) BETWEEN 2 AND 150);
ALTER TABLE customer_access_challenges ADD COLUMN phone text CHECK (char_length(phone) BETWEEN 5 AND 40);

CREATE TABLE customer_password_resets (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  credential_stamp text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_password_resets_customer_idx ON customer_password_resets(customer_id);
CREATE INDEX customer_password_resets_expiry_idx ON customer_password_resets(expires_at);
