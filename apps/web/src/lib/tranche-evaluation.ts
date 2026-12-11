import { evaluateTrancheGate } from "@/lib/domain-engines";
import { JV_CAPITAL_TRANCHES } from "@/lib/ph-grid-data";

/**
 * Evaluate every JV capital tranche gate, optionally with simulated data-confidence or
 * collection-efficiency values. Shared by the tranche page and by the server when it
 * records a gate decision, so the recorded outcome never depends on client-sent results.
 */
export function evaluateTranches(overrides: {
  confidenceOverride: number | null;
  collectionOverride: number | null;
}) {
  return JV_CAPITAL_TRANCHES.map((tranche) => {
    const effectiveConfidence = overrides.confidenceOverride ?? tranche.dataConfidenceScore;
    const effectiveCollection = overrides.collectionOverride ?? tranche.collectionEfficiencyPct;
    const gate = evaluateTrancheGate(
      effectiveConfidence,
      tranche.rolling3MoDslPct,
      tranche.targetDslPct,
      tranche.minConfidenceScore,
      {
        collectionEfficiencyPct: effectiveCollection,
        minCollectionEfficiencyPct: tranche.minCollectionEfficiencyPct,
      },
    );
    return { ...tranche, effectiveConfidence, effectiveCollection, gate };
  });
}

export type EvaluatedTranche = ReturnType<typeof evaluateTranches>[number];
