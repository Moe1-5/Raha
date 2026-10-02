CREATE TABLE public_rate_limits (
  scope text NOT NULL CHECK (scope IN ('booking_hold','checkout_session','support_message','admin_login')),
  subject_hash text NOT NULL,
  attempts integer NOT NULL CHECK (attempts > 0),
  window_end timestamptz NOT NULL,
  PRIMARY KEY (scope, subject_hash)
);

CREATE INDEX public_rate_limits_expiry_idx ON public_rate_limits(window_end);
