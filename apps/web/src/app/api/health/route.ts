import { NextResponse } from "next/server";
import { z } from "zod";
import { getDatabaseStatus } from "@/lib/persistence";
import { DEFAULT_ORGANIZATION_ID, MAX_CSV_UPLOAD_BYTES } from "@/lib/ph-format";

export const dynamic = "force-dynamic";

const HealthSchema = z.object({
  service: z.literal("blackstart-web"),
  status: z.literal("ok"),
  posture: z.literal("read-only-air-gapped"),
  otWriteCommandsAllowed: z.literal(false),
  ra10173HashingEnabled: z.literal(true),
  maxCsvUploadBytes: z.literal(10_485_760),
  timezone: z.literal("Asia/Manila"),
  database: z.object({
    mode: z.enum(["memory", "postgres"]),
    connected: z.boolean(),
    latencyMs: z.number().optional(),
  }),
  timestamp: z.string(),
});

export async function GET(): Promise<NextResponse> {
  // Public endpoint: report connectivity only, never row counts or error details.
  const db = await getDatabaseStatus(DEFAULT_ORGANIZATION_ID);
  const database =
    db.mode === "memory"
      ? { mode: "memory" as const, connected: true }
      : db.connected
        ? { mode: "postgres" as const, connected: true, latencyMs: db.latencyMs }
        : { mode: "postgres" as const, connected: false };

  const body = HealthSchema.parse({
    service: "blackstart-web",
    status: "ok",
    posture: "read-only-air-gapped",
    otWriteCommandsAllowed: false,
    ra10173HashingEnabled: true,
    maxCsvUploadBytes: MAX_CSV_UPLOAD_BYTES,
    timezone: "Asia/Manila",
    database,
    timestamp: new Date().toISOString(),
  });
  return NextResponse.json(body, { status: 200, headers: { "Cache-Control": "no-store" } });
}
