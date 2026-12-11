-- Deterministic 24-month Philippine Distribution Utility & Rural EC Seed Data
-- Meralco baseline: 5.72% DSL, PHP 12.39/kWh retail rate
-- 3 struggling rural ECs (45 feeders total, 14.2%-18.8% losses) + IEMOP WESM curves

DO $$
DECLARE
  v_org_id uuid := '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
  v_ec_soreco uuid := '11111111-1111-4111-8111-111111111101';
  v_ec_quezelco uuid := '11111111-1111-4111-8111-111111111102';
  v_ec_neeco uuid := '11111111-1111-4111-8111-111111111103';
  v_ec_ids uuid[] := ARRAY[
    '11111111-1111-4111-8111-111111111101'::uuid,
    '11111111-1111-4111-8111-111111111102'::uuid,
    '11111111-1111-4111-8111-111111111103'::uuid
  ];
  v_ec_codes text[] := ARRAY['SORECO-II', 'QUEZELCO-I', 'NEECO-I'];
  v_substations text[] := ARRAY['Sorsogon 69kV', 'Gumaca 69kV', 'Cabanatuan 69kV'];
  v_base_losses numeric[] := ARRAY[18.80, 16.40, 14.20];
  v_feeder_id uuid;
  v_ec_idx integer;
  v_f_idx integer;
  v_m_idx integer;
  v_tech numeric;
  v_nontech numeric;
  v_purchased numeric;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('organization_id', v_org_id)::text, true);

  INSERT INTO public.organizations (id, code, name, role_tier, benchmark_dsl_pct, retail_rate_php_kwh, liquidity_reserve_php)
  VALUES (
    v_org_id,
    'MERALCO-DU',
    'Manila Electric Company (Portfolio Sponsor)',
    'du_sponsor',
    5.72,
    12.3900,
    24500000000.00
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.electric_cooperatives (
    id, organization_id, ec_code, ec_name, province, erc_cluster,
    erc_dsl_cap_pct, blended_gen_trans_cost_php, data_confidence_score
  ) VALUES
    (v_ec_soreco, v_org_id, 'SORECO-II', 'Sorsogon II Electric Cooperative', 'Sorsogon', 'Cluster 2', 10.25, 7.8500, 91.40),
    (v_ec_quezelco, v_org_id, 'QUEZELCO-I', 'Quezon I Electric Cooperative', 'Quezon', 'Cluster 3', 8.25, 7.6200, 96.80),
    (v_ec_neeco, v_org_id, 'NEECO-I', 'Nueva Ecija I Electric Cooperative', 'Nueva Ecija', 'Cluster 3', 8.25, 7.4800, 97.90)
  ON CONFLICT (organization_id, ec_code) DO NOTHING;

  -- Generate 45 feeders (15 per EC) and 24 monthly telemetry points each
  FOR v_ec_idx IN 1..3 LOOP
    FOR v_f_idx IN 1..15 LOOP
      v_feeder_id := gen_random_uuid();
      INSERT INTO public.feeders (
        id, organization_id, ec_id, feeder_code, substation_name,
        nominal_kv, line_length_km, transformer_capacity_mva
      ) VALUES (
        v_feeder_id,
        v_org_id,
        v_ec_ids[v_ec_idx],
        format('%s-FDR-%02s', v_ec_codes[v_ec_idx], v_f_idx),
        v_substations[v_ec_idx],
        13.20,
        14.5 + (v_f_idx * 1.8),
        10.0 + ((v_f_idx % 4) * 2.5)
      )
      ON CONFLICT (organization_id, feeder_code) DO NOTHING;

      FOR v_m_idx IN 0..23 LOOP
        v_tech := round((5.4 + ((v_f_idx % 5) * 0.65) - (v_m_idx * 0.02))::numeric, 2);
        v_nontech := round((v_base_losses[v_ec_idx] - v_tech + (((v_f_idx + v_m_idx) % 3) * 0.35))::numeric, 2);
        v_purchased := 920000 + (v_f_idx * 45000) + ((v_m_idx % 6) * 18000);

        INSERT INTO public.feeder_monthly_telemetry (
          organization_id, feeder_id, billing_month, energy_purchased_kwh, energy_billed_kwh,
          technical_loss_pct, non_technical_loss_pct, avg_voltage_pu, avg_power_factor
        ) VALUES (
          v_org_id,
          v_feeder_id,
          (date '2025-01-01' + (v_m_idx || ' months')::interval)::date,
          v_purchased,
          round(v_purchased * (1 - ((v_tech + v_nontech) / 100.0)), 2),
          v_tech,
          GREATEST(1.20, v_nontech),
          round((0.985 - ((v_f_idx % 6) * 0.012))::numeric, 4),
          round((0.950 - ((v_f_idx % 5) * 0.025))::numeric, 3)
        )
        ON CONFLICT (feeder_id, billing_month) DO NOTHING;
      END LOOP;
    END LOOP;
  END LOOP;

  -- Capital Tranches per EC
  INSERT INTO public.capital_tranches (
    organization_id, ec_id, tranche_number, milestone_name,
    allocated_php, target_dsl_pct, rolling_3mo_dsl_pct, min_confidence_score, disbursement_status
  ) VALUES
    (v_org_id, v_ec_soreco, 1, 'Tranche 1: Automated Metering & GIS Audit', 180000000.00, 17.50, 18.60, 95.00, 'GATE_LOCKED'),
    (v_org_id, v_ec_soreco, 2, 'Tranche 2: 13.2kV Conductor Reconductor & Reclosing', 420000000.00, 13.00, 18.60, 95.00, 'GATE_LOCKED'),
    (v_org_id, v_ec_soreco, 3, 'Tranche 3: ERC Cluster 2 Cap Compliance Bonus', 210000000.00, 10.25, 18.60, 95.00, 'PENDING_AUDIT'),
    (v_org_id, v_ec_quezelco, 1, 'Tranche 1: Automated Metering & GIS Audit', 145000000.00, 16.50, 16.10, 95.00, 'RELEASED'),
    (v_org_id, v_ec_quezelco, 2, 'Tranche 2: Substation Capacitor Banks & Pilferage Sweep', 360000000.00, 12.00, 16.10, 95.00, 'GATE_LOCKED'),
    (v_org_id, v_ec_quezelco, 3, 'Tranche 3: ERC Cluster 3 Cap Compliance Bonus', 190000000.00, 8.25, 16.10, 95.00, 'PENDING_AUDIT'),
    (v_org_id, v_ec_neeco, 1, 'Tranche 1: Automated Metering & GIS Audit', 120000000.00, 14.50, 13.90, 95.00, 'RELEASED'),
    (v_org_id, v_ec_neeco, 2, 'Tranche 2: Feeder Balancing & Transformer Replacement', 290000000.00, 11.20, 13.90, 95.00, 'GATE_LOCKED'),
    (v_org_id, v_ec_neeco, 3, 'Tranche 3: ERC Cluster 3 Cap Compliance Bonus', 165000000.00, 8.25, 13.90, 95.00, 'PENDING_AUDIT')
  ON CONFLICT (ec_id, tranche_number) DO NOTHING;

  -- Historical IEMOP WESM Clearing Curves (Asia/Manila)
  FOR v_m_idx IN 0..23 LOOP
    INSERT INTO public.wesm_clearing_curves (
      organization_id, interval_manila, grid_region, clearing_price_php_kwh,
      reserve_margin_mw, pax_silica_load_mw, alert_status
    ) VALUES (
      v_org_id,
      ('2026-11-28 00:00:00+08'::timestamptz + (v_m_idx || ' hours')::interval),
      'LUZON',
      round((5.45 + (sin(v_m_idx * 0.45) * 2.15) + CASE WHEN v_m_idx BETWEEN 13 AND 16 THEN 2.40 ELSE 0 END)::numeric, 4),
      round((1450 - (sin(v_m_idx * 0.45) * 480) - CASE WHEN v_m_idx BETWEEN 13 AND 16 THEN 520 ELSE 0 END)::numeric, 2),
      CASE WHEN v_m_idx BETWEEN 10 AND 18 THEN 900.00 ELSE 450.00 END,
      CASE
        WHEN v_m_idx BETWEEN 13 AND 15 THEN 'RED ALERT'
        WHEN v_m_idx BETWEEN 11 AND 17 THEN 'YELLOW ALERT'
        ELSE 'NORMAL'
      END
    )
    ON CONFLICT (organization_id, interval_manila, grid_region) DO NOTHING;
  END LOOP;
END $$;
