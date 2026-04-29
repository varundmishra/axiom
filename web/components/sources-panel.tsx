"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText, Cloud, Trash2 } from "lucide-react";
import { Dropzone } from "@/components/dropzone";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DataSource } from "@/lib/types";

interface SourcesPanelProps {
  sources: DataSource[];
  onAddSource: (s: DataSource) => void;
  onClear: () => void;
}

export function SourcesPanel({ sources, onAddSource, onClear }: SourcesPanelProps) {
  const [gcsUri, setGcsUri] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submitGcs = () => {
    setError(null);
    const uri = gcsUri.trim();
    if (!uri.startsWith("gs://")) {
      setError("URI must start with gs://");
      return;
    }
    const name = uri.split("/").pop() || "data";
    const ext = name.split(".").pop()?.toLowerCase();
    onAddSource({
      source_id: name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9_]+/g, "_"),
      uri,
      name,
      kind: ext === "csv" ? "csv" : "excel",
    });
    setGcsUri("");
  };

  return (
    <aside className="flex h-full w-full flex-col gap-6 overflow-y-auto border-r border-border bg-card/40 p-5">
      <div>
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Add data
        </div>
        <Dropzone onUploaded={onAddSource} />
        <div className="my-3 flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="gs://bucket/path/file.xlsx"
            value={gcsUri}
            onChange={(e) => setGcsUri(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitGcs()}
            className="text-xs"
          />
          <Button size="sm" onClick={submitGcs}>Load</Button>
        </div>
        {error && <div className="mt-2 text-xs text-brand">{error}</div>}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          <span>Loaded sources</span>
          {sources.length > 0 && (
            <span className="text-muted-foreground/60 normal-case tracking-normal text-[10px]">
              {sources.length}
            </span>
          )}
        </div>
        {sources.length === 0 ? (
          <div className="rounded-md border border-dashed border-border/60 px-3 py-5 text-center text-xs text-muted-foreground">
            No sources yet. Upload a file or paste a gs:// URI above to begin.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {sources.map((s) => (
              <li
                key={s.uri}
                className={cn(
                  "group flex items-start gap-2.5 rounded-lg border border-border/60 bg-card px-2.5 py-2 transition-colors hover:border-border",
                )}
              >
                <SourceIcon kind={s.kind} uri={s.uri} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-foreground">{s.name}</div>
                  <div className="truncate font-mono text-[10px] text-muted-foreground">{s.uri}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-auto">
        <Button variant="ghost" size="sm" onClick={onClear} className="w-full justify-center text-muted-foreground hover:text-foreground">
          <Trash2 className="mr-1 h-3.5 w-3.5" /> Clear conversation
        </Button>
      </div>
    </aside>
  );
}

function SourceIcon({ kind, uri }: { kind: DataSource["kind"]; uri: string }) {
  const isGcs = uri.startsWith("gs://");
  const Icon = isGcs ? Cloud : kind === "csv" ? FileText : FileSpreadsheet;
  const cls =
    isGcs ? "text-sky-500 bg-sky-500/10"
    : kind === "csv" ? "text-emerald-500 bg-emerald-500/10"
    : "text-violet-500 bg-violet-500/10";
  return (
    <div className={cn("mt-0.5 grid h-7 w-7 flex-shrink-0 place-items-center rounded-md", cls)}>
      <Icon className="h-3.5 w-3.5" />
    </div>
  );
}
