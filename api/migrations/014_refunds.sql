-- Bind bookings to their actual funding payment. Do not guess when history is ambiguous.
ALTER TABLE bookings ADD COLUMN funding_payment_attempt_id uuid REFERENCES payment_attempts(id);
CREATE UNIQUE INDEX booking_funding_payment_idx ON bookings(funding_payment_attempt_id) WHERE funding_payment_attempt_id IS NOT NULL;
UPDATE bookings b SET funding_payment_attempt_id=c.id FROM (
  SELECT b.id AS booking_id,(array_agg(p.id))[1] AS id
  FROM bookings b JOIN payment_attempts p ON p.hold_id=b.hold_id AND p.amount_halalas=b.total_halalas
  WHERE p.status IN ('paid','refunded') AND NOT EXISTS(SELECT 1 FROM payment_exceptions e WHERE e.payment_attempt_id=p.id)
  GROUP BY b.id HAVING count(*)=1
) c WHERE c.booking_id=b.id;

CREATE TABLE payment_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_attempt_id uuid NOT NULL REFERENCES payment_attempts(id),
  idempotency_key uuid NOT NULL UNIQUE,
  amount_halalas integer NOT NULL CHECK(amount_halalas>0),
  reason text NOT NULL CHECK(length(reason) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','succeeded','uncertain','failed','voided')),
  execution_mode text CHECK(execution_mode='simulation'),
  execution_outcome text CHECK(execution_outcome IN ('succeeded','uncertain','failed')),
  reconciliation_outcome text CHECK(reconciliation_outcome IN ('succeeded','failed')),
  reference text UNIQUE,
  reconciliation_note text CHECK(length(reconciliation_note) BETWEEN 5 AND 2000),
  created_by uuid NOT NULL REFERENCES users(id),
  updated_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status IN ('draft','voided') AND execution_mode IS NULL AND execution_outcome IS NULL AND reference IS NULL)
    OR (status IN ('succeeded','uncertain','failed') AND execution_mode='simulation' AND execution_outcome IS NOT NULL AND reference IS NOT NULL)),
  CHECK ((reconciliation_outcome IS NULL AND reconciliation_note IS NULL)
    OR (execution_outcome='uncertain' AND reconciliation_outcome=status AND reconciliation_note IS NOT NULL))
);
CREATE INDEX payment_refunds_payment_idx ON payment_refunds(payment_attempt_id,created_at DESC,id DESC);
CREATE INDEX payment_refunds_status_idx ON payment_refunds(status,created_at DESC,id DESC);
