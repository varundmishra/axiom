/**
 * Upload route.
 *
 * Two modes:
 *   - GCS_UPLOAD_BUCKET set → write to GCS, return gs:// URI
 *   - else                  → write to UPLOAD_DIR (default /tmp/tts-uploads),
 *                              return absolute local path. The agent loads it
 *                              with load_csv / load_excel.
 *
 * Local mode only works when the agent runs in the same machine (i.e. via
 * agents-cli playground at LOCAL_AGENT_URL). For Cloud Run prod, set
 * GCS_UPLOAD_BUCKET so Vertex Agent Engine can read the uploaded files.
 */

import { NextRequest, NextResponse } from "next/server";
import { Storage } from "@google-cloud/storage";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set([".csv", ".xlsx", ".xls"]);
const BUCKET = process.env.GCS_UPLOAD_BUCKET ?? "";
const UPLOAD_DIR = process.env.UPLOAD_DIR ?? "/tmp/tts-uploads";

let storage: Storage | null = null;
function gcs(): Storage {
  if (!storage) storage = new Storage();
  return storage;
}

export async function POST(req: NextRequest) {
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file in request" }, { status: 400 });
  }
  const ext = path.extname(file.name).toLowerCase();
  if (!ALLOWED.has(ext)) {
    return NextResponse.json(
      { error: `Unsupported file type ${ext}. Allowed: ${[...ALLOWED].join(", ")}` },
      { status: 400 },
    );
  }

  const id = randomUUID().slice(0, 10);
  const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, "_");
  const storedName = `${id}_${safeName}`;
  const buf = Buffer.from(await file.arrayBuffer());

  try {
    if (BUCKET) {
      const objectName = `uploads/${storedName}`;
      await gcs()
        .bucket(BUCKET)
        .file(objectName)
        .save(buf, {
          contentType: file.type || "application/octet-stream",
          resumable: false,
        });
      return NextResponse.json({
        uri: `gs://${BUCKET}/${objectName}`,
        name: file.name,
        kind: "gcs",
      });
    }
    // Local fallback (dev only)
    await mkdir(UPLOAD_DIR, { recursive: true });
    const dest = path.join(UPLOAD_DIR, storedName);
    await writeFile(dest, buf);
    return NextResponse.json({
      uri: dest,
      name: file.name,
      kind: "local",
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "unknown";
    return NextResponse.json({ error: `Upload failed: ${msg}` }, { status: 500 });
  }
}
