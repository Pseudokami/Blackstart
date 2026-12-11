"use client";

import { Database } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";

const StatusSchema = z.union([
  z.object({ mode: z.literal("memory") }),
  z.object({
    mode: z.literal("postgres"),
    connected: z.literal(true),
    latencyMs: z.number(),
    counts: z.object({
      users: z.number(),
      ingest_batches: z.number(),
      field_inspections: z.number(),
      audit_events: z.number(),
    }),
  }),
  z.object({ mode: z.literal("postgres"), connected: z.literal(false) }),
]);

type Status = z.infer<typeof StatusSchema>;

/** Header badge showing where this tenant's data is stored and whether the database is reachable. */
export function DatabaseBadge() {
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/v1/storage/status", { cache: "no-store" });
        if (!res.ok) {
          return;
        }
        const parsed = StatusSchema.safeParse(await res.json());
        if (parsed.success && !cancelled) {
          setStatus(parsed.data);
        }
      } catch {
        // Badge is informational; ignore network errors.
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  if (status === null) {
    return null;
  }

  if (status.mode === "memory") {
    return (
      <span className="hidden items-center gap-1.5 border border-warn/40 bg-warn/10 px-3 py-1.5 text-xs font-semibold text-warn md:inline-flex">
        <Database className="h-3.5 w-3.5" aria-hidden="true" />
        IN-MEMORY (NO DATABASE)
      </span>
    );
  }

  if (!status.connected) {
    return (
      <span className="hidden items-center gap-1.5 border border-bleed/45 bg-bleed/10 px-3 py-1.5 text-xs font-semibold text-bleed md:inline-flex">
        <Database className="h-3.5 w-3.5" aria-hidden="true" />
        DATABASE UNREACHABLE
      </span>
    );
  }

  const c = status.counts;
  return (
    <span
      title={`${c.users} users · ${c.ingest_batches} CSV batches · ${c.field_inspections} field inspections · ${c.audit_events} audit events`}
      className="hidden items-center gap-1.5 border border-steel/40 bg-steel/10 px-3 py-1.5 text-xs font-semibold text-steel md:inline-flex"
    >
      <Database className="h-3.5 w-3.5" aria-hidden="true" />
      POSTGRES · {status.latencyMs} ms
    </span>
  );
}
