ALTER TABLE hotel_settlement_entries
  ADD COLUMN settlement_mode text CHECK(settlement_mode IN ('external_record','simulation')),
  ADD COLUMN external_reference text,
  ADD COLUMN cancellation_reconciled_at timestamptz;
-- Historic settled rows are operator records, not verified bank transfers.
UPDATE hotel_settlement_entries SET settlement_mode='external_record' WHERE status='settled';
CREATE UNIQUE INDEX settlement_external_reference_idx ON hotel_settlement_entries(external_reference) WHERE external_reference IS NOT NULL;

CREATE TABLE hotel_payout_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id),
  idempotency_key uuid NOT NULL UNIQUE,
  amount_halalas integer NOT NULL CHECK(amount_halalas>0),
  note text NOT NULL CHECK(length(note) BETWEEN 5 AND 2000),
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
CREATE TABLE hotel_payout_items (
  batch_id uuid NOT NULL REFERENCES hotel_payout_batches(id),
  settlement_id uuid NOT NULL REFERENCES hotel_settlement_entries(id),
  amount_halalas integer NOT NULL CHECK(amount_halalas>0),
  released_at timestamptz,
  PRIMARY KEY(batch_id,settlement_id)
);
CREATE UNIQUE INDEX payout_active_settlement_idx ON hotel_payout_items(settlement_id) WHERE released_at IS NULL;
CREATE INDEX hotel_payout_batches_list_idx ON hotel_payout_batches(hotel_id,created_at DESC,id DESC);
