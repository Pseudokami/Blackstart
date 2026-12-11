-- Blackstart: application role, grants, and the sign-in lookup policy.
--
-- The web app connects with the database owner's credentials but runs every statement
-- after `SET LOCAL ROLE blackstart_app`. That role cannot bypass row-level security, so
-- tenant isolation holds even when the login role (for example a hosted provider's owner
-- role) has BYPASSRLS.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'blackstart_app') THEN
    CREATE ROLE blackstart_app NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- On a reused (pooled) connection, a transaction-local claim reverts to '' rather than
-- NULL once its transaction ends, and ''::jsonb raises an error. Treat '' as "no claim".
CREATE OR REPLACE FUNCTION public.jwt_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'organization_id',
    ''
  )::uuid;
$$;

-- Let the connecting role switch into blackstart_app.
GRANT blackstart_app TO CURRENT_USER;

GRANT USAGE ON SCHEMA public TO blackstart_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO blackstart_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO blackstart_app;
GRANT EXECUTE ON FUNCTION public.jwt_organization_id() TO blackstart_app;

-- The organization name a user typed at sign-up (display only; tenancy uses organization_id).
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS organization_label text;

-- Sign-in must find an account by email before it knows the tenant. This SELECT-only
-- policy applies only inside a transaction that sets blackstart.auth_lookup = 'on'
-- (see withAuthLookupTransaction in apps/web/src/lib/db.ts). Writes stay tenant-scoped.
DROP POLICY IF EXISTS users_login_lookup ON public.users;
CREATE POLICY users_login_lookup
  ON public.users
  FOR SELECT
  TO blackstart_app
  USING (current_setting('blackstart.auth_lookup', true) = 'on');
