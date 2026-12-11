-- Blackstart: organization admins, invitations, password reset and email verification
-- tokens, account deactivation, and a rate limiter shared by every server instance.
--
-- Roles are no longer chosen at sign-up. A person either creates a new organization (and
-- becomes its admin) or joins an existing one through an invitation whose role the admin
-- picked. Tokens are stored only as SHA-256 hashes; the raw token exists only in the link.

-- ---------------------------------------------------------------------------------------
-- 1. Account columns.
-- ---------------------------------------------------------------------------------------
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_org_admin boolean NOT NULL DEFAULT false;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;

-- Accounts created before this migration are treated as verified, and the seeded demo
-- executive administers the demo organization. RLS is forced on users, so the owner lifts
-- FORCE for these two statements only (inside this migration's transaction).
ALTER TABLE public.users NO FORCE ROW LEVEL SECURITY;
UPDATE public.users SET email_verified_at = created_at WHERE email_verified_at IS NULL;
UPDATE public.users SET is_org_admin = true WHERE id = '8b1e3c44-91a1-4f5b-b0f4-2135a4b10001';
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------
-- 2. Invitations: how people join an existing organization.
-- ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL CHECK (
    role IN (
      'CEO Portfolio View',
      'EC General Manager',
      'Field Auditor',
      'ERC Compliance Read-Only'
    )
  ),
  token_hash char(64) NOT NULL UNIQUE,
  invited_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  accepted_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_org_invitations_org
  ON public.organization_invitations (organization_id, created_at DESC);

ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_invitations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS organization_invitations_tenant_isolation ON public.organization_invitations;
CREATE POLICY organization_invitations_tenant_isolation
  ON public.organization_invitations
  FOR ALL
  TO blackstart_app
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

-- Opening an invitation link happens before the visitor belongs to any tenant: the app
-- finds the invitation by its token hash inside an auth-lookup transaction (SELECT only).
DROP POLICY IF EXISTS organization_invitations_token_lookup ON public.organization_invitations;
CREATE POLICY organization_invitations_token_lookup
  ON public.organization_invitations
  FOR SELECT
  TO blackstart_app
  USING (current_setting('blackstart.auth_lookup', true) = 'on');

-- ---------------------------------------------------------------------------------------
-- 3. Single-use tokens for password reset and email verification.
-- ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('password_reset', 'email_verification')),
  token_hash char(64) NOT NULL UNIQUE,
  -- NULL when the account holder asked for it; otherwise the admin who generated the link.
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON public.auth_tokens (user_id, purpose, created_at DESC);

ALTER TABLE public.auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_tokens FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS auth_tokens_tenant_isolation ON public.auth_tokens;
CREATE POLICY auth_tokens_tenant_isolation
  ON public.auth_tokens
  FOR ALL
  TO blackstart_app
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

DROP POLICY IF EXISTS auth_tokens_token_lookup ON public.auth_tokens;
CREATE POLICY auth_tokens_token_lookup
  ON public.auth_tokens
  FOR SELECT
  TO blackstart_app
  USING (current_setting('blackstart.auth_lookup', true) = 'on');

-- Invitations and tokens are kept as a record: they are marked used or revoked, never deleted.
GRANT SELECT, INSERT, UPDATE ON public.organization_invitations, public.auth_tokens TO blackstart_app;
REVOKE DELETE ON public.organization_invitations, public.auth_tokens FROM blackstart_app;

-- ---------------------------------------------------------------------------------------
-- 4. Shared rate limiting.
--
-- Not tenant data: one counter per hashed key (for example sign-in attempts from one IP).
-- The app role gets no direct access to the table; it can only call the function below,
-- which runs as the table owner. RLS is enabled with no policies so nothing else can read it.
-- ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limit_counters (
  bucket_key char(64) PRIMARY KEY,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL
);

ALTER TABLE public.rate_limit_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limit_counters FROM blackstart_app;
REVOKE ALL ON public.rate_limit_counters FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.blackstart_rate_limit_hit(
  p_bucket_key text,
  p_max_hits integer,
  p_window_seconds integer
)
RETURNS TABLE (allowed boolean, remaining integer, retry_after_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_window interval := make_interval(secs => GREATEST(p_window_seconds, 1));
  v_hits integer;
  v_start timestamptz;
BEGIN
  IF p_bucket_key !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'bucket key must be a SHA-256 hex digest';
  END IF;

  INSERT INTO public.rate_limit_counters AS c (bucket_key, window_start, hits)
  VALUES (p_bucket_key, clock_timestamp(), 1)
  ON CONFLICT (bucket_key) DO UPDATE
    SET window_start = CASE
          WHEN c.window_start <= clock_timestamp() - v_window THEN clock_timestamp()
          ELSE c.window_start
        END,
        hits = CASE
          WHEN c.window_start <= clock_timestamp() - v_window THEN 1
          ELSE c.hits + 1
        END
  RETURNING c.hits, c.window_start INTO v_hits, v_start;

  -- Occasionally clear counters whose window ended long ago.
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limit_counters WHERE window_start < clock_timestamp() - interval '1 day';
  END IF;

  allowed := v_hits <= p_max_hits;
  remaining := GREATEST(p_max_hits - v_hits, 0);
  retry_after_seconds := CASE
    WHEN v_hits <= p_max_hits THEN 0
    ELSE GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_start + v_window - clock_timestamp())))::integer)
  END;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.blackstart_rate_limit_hit(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.blackstart_rate_limit_hit(text, integer, integer) TO blackstart_app;

-- Hosted Postgres (Supabase) grants new objects to its API roles by default. Blackstart does
-- not use that API, so take those grants back where the roles exist.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON public.rate_limit_counters FROM %I', api_role);
      EXECUTE format(
        'REVOKE ALL ON FUNCTION public.blackstart_rate_limit_hit(text, integer, integer) FROM %I',
        api_role
      );
    END IF;
  END LOOP;
END
$$;
