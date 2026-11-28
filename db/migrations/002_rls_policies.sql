-- Blackstart PostgreSQL 18.7 Row-Level Security (RLS) Policies
-- Every business table enforces strict tenant isolation against JWT organization_id claims.

CREATE OR REPLACE FUNCTION public.jwt_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    current_setting('request.jwt.claims', true)::jsonb ->> 'organization_id',
    ''
  )::uuid;
$$;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.electric_cooperatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.electric_cooperatives FORCE ROW LEVEL SECURITY;

ALTER TABLE public.feeders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feeders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.feeder_monthly_telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feeder_monthly_telemetry FORCE ROW LEVEL SECURITY;

ALTER TABLE public.wesm_clearing_curves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wesm_clearing_curves FORCE ROW LEVEL SECURITY;

ALTER TABLE public.capital_tranches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capital_tranches FORCE ROW LEVEL SECURITY;

ALTER TABLE public.telemetry_ingest_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telemetry_ingest_batches FORCE ROW LEVEL SECURITY;

ALTER TABLE public.consumer_metering_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumer_metering_records FORCE ROW LEVEL SECURITY;

ALTER TABLE public.field_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.field_inspections FORCE ROW LEVEL SECURITY;

CREATE POLICY organizations_tenant_isolation
  ON public.organizations
  FOR ALL
  USING (id = public.jwt_organization_id())
  WITH CHECK (id = public.jwt_organization_id());

CREATE POLICY electric_cooperatives_tenant_isolation
  ON public.electric_cooperatives
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY feeders_tenant_isolation
  ON public.feeders
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY feeder_monthly_telemetry_tenant_isolation
  ON public.feeder_monthly_telemetry
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY wesm_clearing_curves_tenant_isolation
  ON public.wesm_clearing_curves
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY capital_tranches_tenant_isolation
  ON public.capital_tranches
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY telemetry_ingest_batches_tenant_isolation
  ON public.telemetry_ingest_batches
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY consumer_metering_records_tenant_isolation
  ON public.consumer_metering_records
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY field_inspections_tenant_isolation
  ON public.field_inspections
  FOR ALL
  USING (organization_id = public.jwt_organization_id())
  WITH CHECK (organization_id = public.jwt_organization_id());
