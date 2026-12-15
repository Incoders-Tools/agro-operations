-- Additive personal accounts and the data protection keys that keep their sessions across restarts. Runs after 001-014
-- through the migration runner, in one transaction. Every statement is safe to rerun and keeps existing rows.

-- The 002 table, for databases baselined at 014 that never applied 002 (the local launcher applied migrations by table checks).
CREATE TABLE IF NOT EXISTS identity_accounts (
    id uuid PRIMARY KEY,
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    email_verified boolean NOT NULL DEFAULT false,
    active boolean NOT NULL DEFAULT false,
    security_stamp text NOT NULL
);

-- Accounts created by an administrator: a role, an optional staff member, and a forced password change after a temporary
-- password. Accounts are deactivated, never deleted. revision guards administrator edits; last_login_at is informative.
ALTER TABLE identity_accounts
    ADD COLUMN IF NOT EXISTS display_name text
        CONSTRAINT identity_accounts_display_name_check CHECK (length(btrim(display_name)) > 0 AND length(display_name) <= 200),
    ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'ingeniero'
        CONSTRAINT identity_accounts_role_check CHECK (role IN ('administrador', 'ingeniero')),
    ADD COLUMN IF NOT EXISTS staff_id uuid
        CONSTRAINT identity_accounts_staff_id_fkey REFERENCES staff(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 1
        CONSTRAINT identity_accounts_revision_check CHECK (revision > 0),
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
-- Emails compare case-insensitively; older rows may be stored in upper case by the invitation service.
CREATE UNIQUE INDEX IF NOT EXISTS identity_accounts_email_ci_idx ON identity_accounts (lower(email));
CREATE INDEX IF NOT EXISTS identity_accounts_staff_id_idx ON identity_accounts (staff_id);

-- ASP.NET Core data protection key ring (one XML element per key), shared by every API instance of the environment.
CREATE TABLE IF NOT EXISTS data_protection_keys (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    friendly_name text NOT NULL,
    xml text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
