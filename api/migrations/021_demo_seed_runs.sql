-- Operational metadata only. Seeding routes are unavailable outside guarded demo/test databases.
CREATE TABLE demo_seed_runs (
  id uuid PRIMARY KEY,
  profile text NOT NULL CHECK(profile IN ('preview','dense')),
  created_by uuid NOT NULL REFERENCES users(id),
  counts jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
