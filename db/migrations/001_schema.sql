-- Blackstart PostgreSQL 18.7 Schema
-- Strictly read-only OT telemetry & capital governance storage.
-- Zero SCADA actuator or breaker control tables are modeled or exposed.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  role_tier text NOT NULL CHECK (role_tier IN ('du_sponsor', 'ec_partner', 'erc_observer')),
  benchmark_dsl_pct numeric(5, 2) NOT NULL DEFAULT 5.72,
  retail_rate_php_kwh numeric(8, 4) NOT NULL DEFAULT 12.3900,
  liquidity_reserve_php numeric(16, 2) NOT NULL DEFAULT 18500000000.00,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.electric_cooperatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  ec_code text NOT NULL,
  ec_name text NOT NULL,
  province text NOT NULL,
  erc_cluster text NOT NULL CHECK (erc_cluster IN ('Cluster 1', 'Cluster 2', 'Cluster 3')),
  erc_dsl_cap_pct numeric(5, 2) NOT NULL CHECK (erc_dsl_cap_pct > 0),
  blended_gen_trans_cost_php numeric(8, 4) NOT NULL CHECK (blended_gen_trans_cost_php > 0),
  data_confidence_score numeric(5, 2) NOT NULL DEFAULT 96.50 CHECK (data_confidence_score >= 0 AND data_confidence_score <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, ec_code)
);

CREATE TABLE IF NOT EXISTS public.feeders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  ec_id uuid NOT NULL REFERENCES public.electric_cooperatives(id) ON DELETE CASCADE,
  feeder_code text NOT NULL,
  substation_name text NOT NULL,
  nominal_kv numeric(6, 2) NOT NULL CHECK (nominal_kv > 0),
  line_length_km numeric(7, 2) NOT NULL CHECK (line_length_km > 0),
  transformer_capacity_mva numeric(6, 2) NOT NULL CHECK (transformer_capacity_mva > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, feeder_code)
);

CREATE TABLE IF NOT EXISTS public.feeder_monthly_telemetry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  feeder_id uuid NOT NULL REFERENCES public.feeders(id) ON DELETE CASCADE,
  billing_month date NOT NULL,
  energy_purchased_kwh numeric(14, 2) NOT NULL CHECK (energy_purchased_kwh >= 0),
  energy_billed_kwh numeric(14, 2) NOT NULL CHECK (energy_billed_kwh >= 0),
  technical_loss_pct numeric(5, 2) NOT NULL CHECK (technical_loss_pct >= 0),
  non_technical_loss_pct numeric(5, 2) NOT NULL CHECK (non_technical_loss_pct >= 0),
  total_dsl_pct numeric(5, 2) GENERATED ALWAYS AS (technical_loss_pct + non_technical_loss_pct) STORED,
  avg_voltage_pu numeric(5, 4) NOT NULL CHECK (avg_voltage_pu > 0 AND avg_voltage_pu <= 2.0),
  avg_power_factor numeric(4, 3) NOT NULL CHECK (avg_power_factor >= 0 AND avg_power_factor <= 1.0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (feeder_id, billing_month)
);

CREATE TABLE IF NOT EXISTS public.wesm_clearing_curves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  interval_manila timestamptz NOT NULL,
  grid_region text NOT NULL CHECK (grid_region IN ('LUZON', 'VISAYAS', 'MINDANAO')),
  clearing_price_php_kwh numeric(8, 4) NOT NULL CHECK (clearing_price_php_kwh >= 0),
  reserve_margin_mw numeric(10, 2) NOT NULL,
  pax_silica_load_mw numeric(10, 2) NOT NULL DEFAULT 0,
  alert_status text NOT NULL CHECK (alert_status IN ('NORMAL', 'YELLOW ALERT', 'RED ALERT')),
  UNIQUE (organization_id, interval_manila, grid_region)
);

CREATE TABLE IF NOT EXISTS public.capital_tranches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  ec_id uuid NOT NULL REFERENCES public.electric_cooperatives(id) ON DELETE CASCADE,
  tranche_number integer NOT NULL CHECK (tranche_number IN (1, 2, 3)),
  milestone_name text NOT NULL,
  allocated_php numeric(15, 2) NOT NULL CHECK (allocated_php >= 0),
  target_dsl_pct numeric(5, 2) NOT NULL CHECK (target_dsl_pct > 0),
  rolling_3mo_dsl_pct numeric(5, 2) NOT NULL CHECK (rolling_3mo_dsl_pct >= 0),
  min_confidence_score numeric(5, 2) NOT NULL DEFAULT 95.00,
  disbursement_status text NOT NULL CHECK (disbursement_status IN ('RELEASED', 'GATE_LOCKED', 'PENDING_AUDIT')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ec_id, tranche_number)
);

CREATE TABLE IF NOT EXISTS public.telemetry_ingest_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  filename text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  row_count integer NOT NULL CHECK (row_count >= 0),
  sanitized_cell_count integer NOT NULL DEFAULT 0 CHECK (sanitized_cell_count >= 0),
  data_confidence_score numeric(5, 2) NOT NULL CHECK (data_confidence_score >= 0 AND data_confidence_score <= 100),
  sha256_digest text NOT NULL CHECK (sha256_digest ~ '^[0-9a-f]{64}$'),
  ingested_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.consumer_metering_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.telemetry_ingest_batches(id) ON DELETE CASCADE,
  -- RA 10173 compliance: irreversible 64-char SHA-256 salted account hash only
  account_hash char(64) NOT NULL CHECK (account_hash ~ '^[0-9a-f]{64}$'),
  feeder_code text NOT NULL,
  billing_period text NOT NULL,
  kwh_consumed numeric(12, 3) NOT NULL CHECK (kwh_consumed >= 0),
  voltage_pu numeric(5, 4) NOT NULL CHECK (voltage_pu > 0 AND voltage_pu <= 2.0),
  power_factor numeric(4, 3) NOT NULL CHECK (power_factor >= 0 AND power_factor <= 1.0),
  anomaly_score numeric(6, 4) NOT NULL DEFAULT 0,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.field_inspections (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  feeder_code text NOT NULL,
  pole_tag text NOT NULL,
  anomaly_category text NOT NULL CHECK (anomaly_category IN ('METER_BYPASS', 'TAP_LINE_PILFERAGE', 'TRANSFORMER_OVERLOAD', 'VEGETATION_FAULT')),
  latitude numeric(9, 6) NOT NULL,
  longitude numeric(9, 6) NOT NULL,
  notes text NOT NULL,
  captured_at timestamptz NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ec_org ON public.electric_cooperatives (organization_id, ec_code);
CREATE INDEX IF NOT EXISTS idx_feeders_org_ec ON public.feeders (organization_id, ec_id);
CREATE INDEX IF NOT EXISTS idx_feeder_monthly_org ON public.feeder_monthly_telemetry (organization_id, billing_month DESC);
CREATE INDEX IF NOT EXISTS idx_wesm_org_interval ON public.wesm_clearing_curves (organization_id, interval_manila DESC);
CREATE INDEX IF NOT EXISTS idx_tranches_org ON public.capital_tranches (organization_id, ec_id);
CREATE INDEX IF NOT EXISTS idx_field_inspections_org ON public.field_inspections (organization_id, captured_at DESC);
