import Dexie, { type Table } from "dexie";
import type { FieldInspectionPayload } from "@/lib/schemas";

export interface LocalFieldInspection extends FieldInspectionPayload {
  sync_status: "PENDING" | "SYNCED";
  synced_at?: string;
}

class BlackstartFieldDatabase extends Dexie {
  inspections!: Table<LocalFieldInspection, string>;

  constructor() {
    super("blackstart_field_pwa_v1");
    this.version(1).stores({
      inspections: "id, feeder_code, sync_status, captured_at",
    });
  }
}

let dbInstance: BlackstartFieldDatabase | null = null;

/**
 * Lazy client-only Dexie IndexedDB accessor so SSR never touches window.indexedDB.
 */
export function getFieldDb(): BlackstartFieldDatabase {
  if (typeof window === "undefined") {
    throw new Error("getFieldDb can only be called in the browser.");
  }
  if (dbInstance === null) {
    dbInstance = new BlackstartFieldDatabase();
  }
  return dbInstance;
}
