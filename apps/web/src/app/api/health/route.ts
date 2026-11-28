import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_CSV_UPLOAD_BYTES } from "@/lib/ph-format";

const HealthSchema = z.object({
  service: z.literal("blackstart-web"),
  status: z.literal("ok"),
  posture: z.literal("read-only-air-gapped"),
  otWriteCommandsAllowed: z.literal(false),
  ra10173HashingEnabled: z.literal(true),
  maxCsvUploadBytes: z.literal(10_485_760),
  timezone: z.literal("Asia/Manila"),
  timestamp: z.string(),
});

export async function GET(): Promise<NextResponse> {
  const body = HealthSchema.parse({
    service: "blackstart-web",
    status: "ok",
    posture: "read-only-air-gapped",
    otWriteCommandsAllowed: false,
    ra10173HashingEnabled: true,
    maxCsvUploadBytes: MAX_CSV_UPLOAD_BYTES,
    timezone: "Asia/Manila",
    timestamp: new Date().toISOString(),
  });
  return NextResponse.json(body, { status: 200 });
}
