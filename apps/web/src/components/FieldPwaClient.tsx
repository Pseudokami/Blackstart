"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { CheckCircle2, MapPin, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { getCsrfHeaders } from "@/lib/csrf-client";
import { getFieldDb, type LocalFieldInspection } from "@/lib/field-db";
import { DEFAULT_ORGANIZATION_ID, formatManilaTimestamp } from "@/lib/ph-format";

const ANOMALY_OPTIONS = [
  "METER_BYPASS",
  "TAP_LINE_PILFERAGE",
  "TRANSFORMER_OVERLOAD",
  "VEGETATION_FAULT",
] as const;

export function FieldPwaClient() {
  const headingId = useId();
  const feederId = useId();
  const poleId = useId();
  const categoryId = useId();
  const notesId = useId();

  const [isOnline, setIsOnline] = useState(true);
  const [feederCode, setFeederCode] = useState("SORECO-FDR-02");
  const [poleTag, setPoleTag] = useState("POLE-SR-4419");
  const [category, setCategory] =
    useState<(typeof ANOMALY_OPTIONS)[number]>("TAP_LINE_PILFERAGE");
  const [latitude, setLatitude] = useState("12.9742");
  const [longitude, setLongitude] = useState("124.0058");
  const [notes, setNotes] = useState("Suspected secondary tap jumper near sitio junction.");
  const [records, setRecords] = useState<LocalFieldInspection[]>([]);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  async function refreshRecords(): Promise<void> {
    const db = getFieldDb();
    const list = await db.inspections.orderBy("captured_at").reverse().toArray();
    setRecords(list);
  }

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      const db = getFieldDb();
      const list = await db.inspections.orderBy("captured_at").reverse().toArray();
      if (active) {
        setRecords(list);
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  async function handleSaveInspection(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const db = getFieldDb();
    const newRecord: LocalFieldInspection = {
      id: crypto.randomUUID(),
      organization_id: DEFAULT_ORGANIZATION_ID,
      feeder_code: feederCode.trim(),
      pole_tag: poleTag.trim(),
      anomaly_category: category,
      latitude: Number(latitude) || 12.9742,
      longitude: Number(longitude) || 124.0058,
      notes: notes.trim(),
      captured_at: new Date().toISOString(),
      sync_status: "PENDING",
    };

    await db.inspections.put(newRecord);
    await refreshRecords();
    setSyncMessage(
      isOnline
        ? "Saved to IndexedDB queue. Ready to reconcile."
        : "Offline mode active: saved to IndexedDB queue for background reconciliation.",
    );
  }

  async function handleSyncQueue(): Promise<void> {
    if (!isOnline) {
      setSyncMessage("Cannot sync while Offline Simulation is enabled.");
      return;
    }

    const db = getFieldDb();
    const pending = await db.inspections.where("sync_status").equals("PENDING").toArray();
    if (pending.length === 0) {
      setSyncMessage("All field inspections are already reconciled.");
      return;
    }

    setSyncing(true);
    try {
      const res = await fetch("/api/v1/field/sync", {
        method: "POST",
        headers: getCsrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          inspections: pending.map((item) => ({
            id: item.id,
            organization_id: item.organization_id,
            feeder_code: item.feeder_code,
            pole_tag: item.pole_tag,
            anomaly_category: item.anomaly_category,
            latitude: item.latitude,
            longitude: item.longitude,
            notes: item.notes,
            captured_at: item.captured_at,
          })),
        }),
      });

      if (!res.ok) {
        setSyncMessage(`Sync failed with HTTP ${res.status}.`);
        return;
      }

      const reconciledAt = new Date().toISOString();
      await db.inspections.bulkPut(
        pending.map((item) => ({
          ...item,
          sync_status: "SYNCED" as const,
          synced_at: reconciledAt,
        })),
      );
      await refreshRecords();
      setSyncMessage(`Idempotently reconciled ${pending.length} inspection(s) via UUID queue.`);
    } finally {
      setSyncing(false);
    }
  }

  const pendingCount = records.filter((r) => r.sync_status === "PENDING").length;

  return (
    <section aria-labelledby={headingId} className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[rgba(148,163,184,0.14)] pb-5 sm:flex-row sm:items-center">
        <div>
          <span className="font-mono text-xs text-cyan-live">
            MODULE E · OFFLINE-FIRST FIELD INSPECTION PWA (DEXIE.JS INDEXEDDB)
          </span>
          <h1 id={headingId} className="mt-1 text-2xl font-bold tracking-tight text-text-primary">
            Provincial Lineman Pilferage &amp; Feeder Audit Companion
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Captures GPS-tagged pole inspections in zero-signal barangays with idempotent UUID
            reconciliation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsOnline((prev) => !prev)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-xs font-semibold ${
              isOnline
                ? "border-emerald-stable/45 bg-emerald-stable/10 text-emerald-stable"
                : "border-amber-alert/50 bg-amber-alert/15 text-amber-alert"
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isOnline ? "Connectivity: ONLINE" : "Connectivity: OFFLINE SIM"}</span>
          </button>

          <button
            type="button"
            disabled={syncing || pendingCount === 0}
            onClick={() => {
              void handleSyncQueue();
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-live px-3.5 py-2 font-mono text-xs font-semibold text-obsidian hover:bg-cyan-live/90 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sync Queue ({pendingCount})</span>
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={(e) => {
            void handleSaveInspection(e);
          }}
          className="space-y-4 rounded-xl border border-[rgba(148,163,184,0.14)] bg-surface/90 p-5 backdrop-blur lg:col-span-5"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={feederId} className="text-xs font-medium text-text-primary">
              Feeder Code
            </label>
            <input
              id={feederId}
              name="feeder_code"
              type="text"
              required
              value={feederCode}
              onChange={(e) => setFeederCode(e.target.value)}
              className="min-h-11 rounded-lg border border-[rgba(148,163,184,0.2)] bg-obsidian px-3 py-2 font-mono text-sm text-text-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={poleId} className="text-xs font-medium text-text-primary">
              Pole / Transformer Tag
            </label>
            <input
              id={poleId}
              name="pole_tag"
              type="text"
              required
              value={poleTag}
              onChange={(e) => setPoleTag(e.target.value)}
              className="min-h-11 rounded-lg border border-[rgba(148,163,184,0.2)] bg-obsidian px-3 py-2 font-mono text-sm text-text-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={categoryId} className="text-xs font-medium text-text-primary">
              Anomaly Category
            </label>
            <select
              id={categoryId}
              name="anomaly_category"
              value={category}
              onChange={(e) => setCategory(e.target.value as (typeof ANOMALY_OPTIONS)[number])}
              className="min-h-11 rounded-lg border border-[rgba(148,163,184,0.2)] bg-obsidian px-3 py-2 font-mono text-sm text-text-primary"
            >
              {ANOMALY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-lat" className="text-xs font-medium text-text-primary">
                GPS Latitude
              </label>
              <input
                id="field-lat"
                type="text"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="min-h-11 rounded-lg border border-[rgba(148,163,184,0.2)] bg-obsidian px-3 py-2 font-mono text-sm text-text-primary"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-lng" className="text-xs font-medium text-text-primary">
                GPS Longitude
              </label>
              <input
                id="field-lng"
                type="text"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="min-h-11 rounded-lg border border-[rgba(148,163,184,0.2)] bg-obsidian px-3 py-2 font-mono text-sm text-text-primary"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={notesId} className="text-xs font-medium text-text-primary">
              Field Observation Notes
            </label>
            <textarea
              id={notesId}
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="rounded-lg border border-[rgba(148,163,184,0.2)] bg-obsidian px-3 py-2 text-sm text-text-primary"
            />
          </div>

          <button
            type="submit"
            className="min-h-11 w-full rounded-lg bg-cyan-live px-4 py-2.5 text-sm font-semibold text-obsidian hover:bg-cyan-live/90"
          >
            Log Offline Inspection (IndexedDB)
          </button>

          <div role="status" aria-live="polite" className="text-xs text-cyan-live">
            {syncMessage}
          </div>
        </form>

        <div className="space-y-3 rounded-xl border border-[rgba(148,163,184,0.14)] bg-surface/90 p-5 backdrop-blur lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[rgba(148,163,184,0.12)] pb-3">
            <h2 className="text-sm font-semibold text-text-primary">
              Local IndexedDB Inspection Queue ({records.length})
            </h2>
            <span className="tabular-nums-mono text-xs text-amber-alert">
              {pendingCount} PENDING SYNC
            </span>
          </div>

          {records.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-muted">
              No field inspections logged yet. Submit an observation to persist it locally in
              IndexedDB.
            </p>
          ) : (
            <ul className="space-y-3">
              {records.map((rec) => (
                <li
                  key={rec.id}
                  className="rounded-lg border border-[rgba(148,163,184,0.14)] bg-obsidian/80 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-cyan-live">
                      {rec.feeder_code} · {rec.pole_tag}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                        rec.sync_status === "SYNCED" ? "text-emerald-stable" : "text-amber-alert"
                      }`}
                    >
                      {rec.sync_status === "SYNCED" && (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {rec.sync_status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-text-primary">{rec.notes}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[11px] text-text-muted">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      {rec.latitude.toFixed(4)}, {rec.longitude.toFixed(4)}
                    </span>
                    <span>{rec.anomaly_category}</span>
                    <span>{formatManilaTimestamp(rec.captured_at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
