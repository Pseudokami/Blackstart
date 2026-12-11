-- Blackstart governance records: ERC report sign-offs, saved macro stress scenarios and the
-- tranche gate decision log.
--
-- All three are append-only for the application: blackstart_app may SELECT and INSERT rows in
-- its own organization, and there are no UPDATE or DELETE policies, so a recorded signature,
-- scenario or gate decision cannot be altered or removed through the app.

CREATE TABLE IF NOT EXISTS public.erc_report_signoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- Reporting month in Asia/Manila, e.g. '2026-12'.
  report_period text NOT NULL CHECK (report_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  signatory_slot text NOT NULL CHECK (signatory_slot IN ('PREPARED', 'REVIEWED', 'APPROVED', 'NOTED')),
  signer_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  signer_name text NOT NULL CHECK (length(signer_name) BETWEEN 1 AND 160),
  signer_role text NOT NULL,
  -- SHA-256 of the report figures at the moment of signing.
  report_digest char(64) NOT NULL CHECK (report_digest ~ '^[0-9a-f]{64}$'),
  ip_address text NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, report_period, signatory_slot)
);

CREATE TABLE IF NOT EXISTS public.macro_stress_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  -- Inputs exactly as validated by MacroStressRequestSchema.
  params jsonb NOT NULL,
  safe_capex_ceiling_php numeric(18, 2) NOT NULL,
  capex_p10_php numeric(18, 2) NOT NULL,
  capex_p50_php numeric(18, 2) NOT NULL,
  capex_p90_php numeric(18, 2) NOT NULL,
  grid_alert_status text NOT NULL,
  pax_silica_draw_mw numeric(10, 2) NOT NULL,
  ilp_dispatch_advisory_mw numeric(10, 2) NOT NULL,
  engine_source text NOT NULL,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tranche_gate_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- Groups the rows written by one "record evaluation" action.
  evaluation_id uuid NOT NULL,
  ec_code text NOT NULL,
  tranche_number integer NOT NULL CHECK (tranche_number BETWEEN 1 AND 9),
  milestone_name text NOT NULL,
  allocated_php numeric(18, 2) NOT NULL CHECK (allocated_php >= 0),
  data_confidence_score numeric(5, 2) NOT NULL,
  rolling_dsl_pct numeric(6, 3) NOT NULL,
  target_dsl_pct numeric(6, 3) NOT NULL,
  collection_efficiency_pct numeric(5, 2) NOT NULL,
  gate_status text NOT NULL CHECK (gate_status IN ('RELEASED', 'GATE_LOCKED')),
  reasons text[] NOT NULL DEFAULT '{}',
  scenario text NOT NULL CHECK (scenario IN ('LIVE', 'SIMULATED')),
  scenario_note text,
  decided_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  decided_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_signoffs_org_period ON public.erc_report_signoffs (organization_id, report_period);
CREATE INDEX IF NOT EXISTS idx_macro_runs_org ON public.macro_stress_runs (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gate_decisions_org ON public.tranche_gate_decisions (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gate_decisions_eval ON public.tranche_gate_decisions (evaluation_id);

ALTER TABLE public.erc_report_signoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erc_report_signoffs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.macro_stress_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.macro_stress_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tranche_gate_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tranche_gate_decisions FORCE ROW LEVEL SECURITY;

-- Read and append within the tenant only. No UPDATE or DELETE policies: append-only.
CREATE POLICY erc_report_signoffs_select ON public.erc_report_signoffs
  FOR SELECT USING (organization_id = public.jwt_organization_id());
CREATE POLICY erc_report_signoffs_insert ON public.erc_report_signoffs
  FOR INSERT WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY macro_stress_runs_select ON public.macro_stress_runs
  FOR SELECT USING (organization_id = public.jwt_organization_id());
CREATE POLICY macro_stress_runs_insert ON public.macro_stress_runs
  FOR INSERT WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY tranche_gate_decisions_select ON public.tranche_gate_decisions
  FOR SELECT USING (organization_id = public.jwt_organization_id());
CREATE POLICY tranche_gate_decisions_insert ON public.tranche_gate_decisions
  FOR INSERT WITH CHECK (organization_id = public.jwt_organization_id());

-- Default privileges from migration 005 already cover new tables; keep the grant explicit
-- and limited to what the policies allow.
GRANT SELECT, INSERT ON public.erc_report_signoffs, public.macro_stress_runs, public.tranche_gate_decisions
  TO blackstart_app;
REVOKE UPDATE, DELETE ON public.erc_report_signoffs, public.macro_stress_runs, public.tranche_gate_decisions
  FROM blackstart_app;
