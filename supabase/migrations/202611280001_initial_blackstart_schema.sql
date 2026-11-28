-- BLACKSTART Initial PostgreSQL 18.7 Schema
-- Strictly read-only OT telemetry & analytics storage.
-- No SCADA actuator or breaker control tables exist in this schema.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Extract authenticated tenant organization_id from PostgreSQL JWT claims setting.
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

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  region text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.feeder_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  feeder_code text NOT NULL,
  substation_name text NOT NULL,
  nominal_kv numeric(6, 2) NOT NULL CHECK (nominal_kv > 0),
  latitude numeric(9, 6) NOT NULL,
  longitude numeric(9, 6) NOT NULL,
  status text NOT NULL CHECK (status IN ('nominal', 'degraded', 'isolated')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, feeder_code)
);

CREATE TABLE IF NOT EXISTS public.telemetry_ingest_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  filename text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  row_count integer NOT NULL CHECK (row_count >= 0),
  sanitized_cell_count integer NOT NULL DEFAULT 0 CHECK (sanitized_cell_count >= 0),
  sha256_digest text NOT NULL CHECK (sha256_digest ~ '^[0-9a-f]{64}$'),
  ingested_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.consumer_metering_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.telemetry_ingest_batches(id) ON DELETE CASCADE,
  -- RA 10173 compliance: only 64-char SHA-256 salted account hashes may be persisted
  account_hash char(64) NOT NULL CHECK (account_hash ~ '^[0-9a-f]{64}$'),
  feeder_code text NOT NULL,
  billing_period text NOT NULL,
  kwh_consumed numeric(12, 3) NOT NULL CHECK (kwh_consumed >= 0),
  voltage_pu numeric(5, 4) NOT NULL CHECK (voltage_pu > 0 AND voltage_pu <= 2.0),
  power_factor numeric(4, 3) NOT NULL CHECK (power_factor >= 0 AND power_factor <= 1.0),
  anomaly_score numeric(5, 4) NOT NULL DEFAULT 0 CHECK (anomaly_score >= 0),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feeder_nodes_org
  ON public.feeder_nodes (organization_id, feeder_code);

CREATE INDEX IF NOT EXISTS idx_ingest_batches_org
  ON public.telemetry_ingest_batches (organization_id, ingested_at DESC);

CREATE INDEX IF NOT EXISTS idx_metering_records_org_feeder
  ON public.consumer_metering_records (organization_id, feeder_code, billing_period);

-- Enforce strict multi-tenant Row-Level Security (RLS) on every business table
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.feeder_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feeder_nodes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.telemetry_ingest_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telemetry_ingest_batches FORCE ROW LEVEL SECURITY;

ALTER TABLE public.consumer_metering_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumer_metering_records FORCE ROW LEVEL SECURITY;

CREATE POLICY organizations_tenant_select
  ON public.organizations
  FOR SELECT
  USING (id = public.jwt_organization_id());

CREATE POLICY feeder_nodes_tenant_select
  ON public.feeder_nodes
  FOR SELECT
  USING (organization_id = public.jwt_organization_id());

CREATE POLICY feeder_nodes_tenant_insert
  ON public.feeder_nodes
  FOR INSERT
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY telemetry_ingest_batches_tenant_select
  ON public.telemetry_ingest_batches
  FOR SELECT
  USING (organization_id = public.jwt_organization_id());

CREATE POLICY telemetry_ingest_batches_tenant_insert
  ON public.telemetry_ingest_batches
  FOR INSERT
  WITH CHECK (organization_id = public.jwt_organization_id());

CREATE POLICY consumer_metering_records_tenant_select
  ON public.consumer_metering_records
  FOR SELECT
  USING (organization_id = public.jwt_organization_id());

CREATE POLICY consumer_metering_records_tenant_insert
  ON public.consumer_metering_records
  FOR INSERT
  WITH CHECK (organization_id = public.jwt_organization_id());
