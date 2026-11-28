-- Blackstart PostgreSQL 18.7 Auth Users & Security Audit Log Migration
-- Enforces strict multi-tenant RLS on user accounts and immutable security audit events.

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (
    role IN (
      'CEO Portfolio View',
      'EC General Manager',
      'Field Auditor',
      'ERC Compliance Read-Only'
    )
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  ip_address text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_org ON public.users (organization_id, email);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON public.security_audit_logs (organization_id, created_at DESC);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs FORCE ROW LEVEL SECURITY;

CREATE POLICY users_tenant_isolation
  ON public.users
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY security_audit_logs_tenant_isolation
  ON public.security_audit_logs
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());
