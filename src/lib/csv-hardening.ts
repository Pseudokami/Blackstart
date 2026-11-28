import { RawMeteringRowSchema, type RawMeteringRow } from "@/lib/schemas";

export const MAX_CSV_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB hard ceiling

const FORMULA_INJECTION_CHARS = new Set(["=", "+", "-", "@"]);

export interface SanitizedCellResult {
  value: string;
  sanitized: boolean;
}

export interface ParsedEcCsvResult {
  rows: RawMeteringRow[];
  sanitizedCellCount: number;
}

/**
 * Strip leading spreadsheet formula-injection prefixes (=, +, -, @) and any
 * leading control characters/whitespace preceding them so rural EC CSV exports
 * cannot execute formulas when inspected in Excel or LibreOffice.
 */
export function sanitizeCell(raw: string): SanitizedCellResult {
  let current = raw.replace(/\r/g, "").trim();
  let sanitized = false;

  while (current.length > 0) {
    const firstChar = current.charAt(0);
    if (FORMULA_INJECTION_CHARS.has(firstChar)) {
      current = current.slice(1).trimStart();
      sanitized = true;
      continue;
    }
    if (firstChar === "\t" || firstChar === "\n") {
      current = current.slice(1).trimStart();
      sanitized = true;
      continue;
    }
    break;
  }

  return { value: current, sanitized };
}

/**
 * RFC-4180 compliant CSV tokenizer handling quoted fields, escaped quotes (""),
 * and CRLF/LF line endings without external dependencies.
 */
function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  const cleanText = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;

  for (let i = 0; i < cleanText.length; i += 1) {
    const char = cleanText.charAt(i);

    if (inQuotes) {
      if (char === '"') {
        const nextChar = cleanText.charAt(i + 1);
        if (nextChar === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (char === "\n") {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim().length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else if (char !== "\r") {
      currentField += char;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim().length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

const REQUIRED_HEADERS = [
  "account_number",
  "feeder_code",
  "billing_period",
  "kwh_consumed",
  "voltage_pu",
  "power_factor",
] as const;

function normalizeHeader(header: string): string {
  return sanitizeCell(header).value.toLowerCase().replace(/\s+/g, "_");
}

function parseFiniteNumber(raw: string, fieldName: string, rowIndex: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Row ${rowIndex + 1} has non-numeric ${fieldName}: "${raw}"`);
  }
  return parsed;
}

/**
 * Parse, formula-sanitize, and Zod-validate an Electric Cooperative CSV payload.
 */
export function parseHardenedEcCsv(csvText: string): ParsedEcCsvResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new Error("CSV must include a header row and at least one metering record.");
  }

  const headerRow = matrix[0];
  if (headerRow === undefined) {
    throw new Error("CSV header row is missing.");
  }

  const headerIndex = new Map<string, number>();
  headerRow.forEach((rawHeader, idx) => {
    headerIndex.set(normalizeHeader(rawHeader), idx);
  });

  for (const required of REQUIRED_HEADERS) {
    if (!headerIndex.has(required)) {
      throw new Error(`CSV is missing required column "${required}".`);
    }
  }

  const rows: RawMeteringRow[] = [];
  let sanitizedCellCount = 0;

  for (let rowIdx = 1; rowIdx < matrix.length; rowIdx += 1) {
    const rawRow = matrix[rowIdx];
    if (rawRow === undefined) {
      continue;
    }

    const getSanitized = (column: (typeof REQUIRED_HEADERS)[number]): string => {
      const colIdx = headerIndex.get(column);
      if (colIdx === undefined) {
        throw new Error(`Missing column index for ${column}`);
      }
      const rawValue = rawRow[colIdx] ?? "";
      const result = sanitizeCell(rawValue);
      if (result.sanitized) {
        sanitizedCellCount += 1;
      }
      return result.value;
    };

    const candidate = {
      accountNumber: getSanitized("account_number"),
      feederCode: getSanitized("feeder_code"),
      billingPeriod: getSanitized("billing_period"),
      kwhConsumed: parseFiniteNumber(getSanitized("kwh_consumed"), "kwh_consumed", rowIdx),
      voltagePu: parseFiniteNumber(getSanitized("voltage_pu"), "voltage_pu", rowIdx),
      powerFactor: parseFiniteNumber(getSanitized("power_factor"), "power_factor", rowIdx),
    };

    const validated = RawMeteringRowSchema.safeParse(candidate);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      throw new Error(
        `Row ${rowIdx + 1} failed validation: ${issue ? issue.message : "invalid metering record"}`,
      );
    }

    rows.push(validated.data);
  }

  return { rows, sanitizedCellCount };
}
