import { NextResponse } from "next/server";
import { currentMode } from "@/lib/agent";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = currentMode();
  return NextResponse.json({
    status: "ok",
    service: "axiom-web",
    mode,
    upload: process.env.GCS_UPLOAD_BUCKET ? "gcs" : "local",
  });
}
