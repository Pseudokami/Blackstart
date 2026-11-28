import { NextResponse } from "next/server";
import { MAX_CSV_UPLOAD_BYTES } from "@/lib/csv-hardening";
import { HealthResponseSchema } from "@/lib/schemas";

export async function GET(): Promise<NextResponse> {
  const payload = HealthResponseSchema.parse({
    service: "blackstart-web",
    status: "ok",
    posture: "read-only-air-gapped",
    otWriteCommandsAllowed: false,
    ra10173HashingEnabled: true,
    maxCsvUploadBytes: MAX_CSV_UPLOAD_BYTES,
    timestamp: new Date().toISOString(),
  });

  return NextResponse.json(payload, { status: 200 });
}
