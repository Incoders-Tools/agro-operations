-- Additive deactivation of master and catalog records, and the import time of provenance records. Runs after 001 and 003-017
-- in one transaction. Every statement is safe to rerun and keeps existing rows: every existing record reads as active.

-- A deactivated record keeps its history and stays listed; the web hides it from the pickers of new records, and the API
-- rejects a new reference to it ("Inactive reference"). Staff has had its own active flag since 013.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE commercial_firms ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE fields ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE plots ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE inputs ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE labor_types ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE stages ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE crops ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE provider_contacts ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

-- Provenance pages newest first. Existing records take the time of this migration (a constant default, so no row is
-- rewritten) and keep their order by id; records written later take the time of their own insert.
ALTER TABLE import_records ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE import_records ALTER COLUMN created_at SET DEFAULT clock_timestamp();
CREATE INDEX IF NOT EXISTS import_records_created_at_idx ON import_records (created_at DESC, id);
