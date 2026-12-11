export const MERALCO_BENCHMARK_DSL_PCT = 5.72;
export const MERALCO_RETAIL_RATE_PHP_KWH = 12.39;
// ERC system-loss caps by cooperative cluster (Product & Go-to-Market memos, refs [2][3]).
export const ERC_CAP_CLUSTER_1_PCT = 12.0;
export const ERC_CAP_CLUSTER_2_PCT = 10.25;
export const ERC_CAP_CLUSTER_3_PCT = 8.25;
export const DEFAULT_ORGANIZATION_ID = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
export const MAX_CSV_UPLOAD_BYTES = 10 * 1024 * 1024;

export function formatPHP(amount: number, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits,
  }).format(amount);
}

export function formatPHPCompact(amount: number): string {
  if (Math.abs(amount) >= 1_000_000_000) {
    return `₱${(amount / 1_000_000_000).toFixed(2)}B`;
  }
  if (Math.abs(amount) >= 1_000_000) {
    return `₱${(amount / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(amount) >= 1_000) {
    return `₱${(amount / 1_000).toFixed(1)}K`;
  }
  return formatPHP(amount, 2);
}

export function formatManilaTimestamp(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return (
    new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date) + " PHT"
  );
}
