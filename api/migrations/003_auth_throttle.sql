CREATE TABLE auth_rate_limits (
  subject_hash text PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts >= 0),
  window_end timestamptz NOT NULL
);

CREATE INDEX auth_rate_limits_expiry_idx ON auth_rate_limits(window_end);
