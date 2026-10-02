ALTER TABLE public_rate_limits DROP CONSTRAINT public_rate_limits_scope_check;
ALTER TABLE public_rate_limits ADD CONSTRAINT public_rate_limits_scope_check CHECK (
  scope IN ('booking_hold','checkout_session','support_message','admin_login',
    'recovery_request','recovery_subject','recovery_verify','credential_reauth',
    'customer_access_request','customer_access_subject','customer_access_verify','payment_verify'));
