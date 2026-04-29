"use client";

import { useCallback, useRef, useState } from "react";
import { Upload, Loader2 } from "lucide-react";
import { uploadFile } from "@/lib/api";
import { cn, formatBytes } from "@/lib/utils";
import type { DataSource } from "@/lib/types";

const ACCEPT = ".csv,.xlsx,.xls";
const MAX_BYTES = 64 * 1024 * 1024;

export function Dropzone({ onUploaded }: { onUploaded: (src: DataSource) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || !files.length) return;
      setError(null);
      for (const file of Array.from(files)) {
        if (file.size > MAX_BYTES) {
          setError(`${file.name} is ${formatBytes(file.size)} — max is 64 MB.`);
          continue;
        }
        setBusy(true);
        try {
          const res = await uploadFile(file);
          const ext = file.name.split(".").pop()?.toLowerCase();
          onUploaded({
            source_id: file.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9_]+/g, "_"),
            uri: res.uri,
            name: res.name,
            kind: ext === "csv" ? "csv" : "excel",
          });
        } catch (e: unknown) {
          setError(e instanceof Error ? e.message : "Upload failed");
        } finally {
          setBusy(false);
        }
      }
    },
    [onUploaded],
  );

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "group relative flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/50 px-4 py-7 transition-all hover:border-brand/60 hover:bg-brand-soft/40",
          dragging && "border-brand bg-brand-soft/60",
          busy && "pointer-events-none opacity-70",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          hidden
          multiple
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className="grid h-9 w-9 place-items-center rounded-full bg-muted text-muted-foreground transition-colors group-hover:bg-brand-soft group-hover:text-brand">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        </div>
        <div className="text-sm font-medium text-foreground">
          {busy ? "Uploading…" : "Drop a file or click to upload"}
        </div>
        <div className="text-[11px] text-muted-foreground">CSV · XLSX · XLS · up to 64 MB</div>
      </button>
      {error && <div className="text-xs text-brand">{error}</div>}
    </div>
  );
}
