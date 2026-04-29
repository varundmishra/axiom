"use client";

import { motion } from "framer-motion";
import { Maximize2 } from "lucide-react";
import { useState } from "react";
import type { ToolResult } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Pull every base64 PNG out of any tool result that carries `charts: string[]`.
 * Currently only `run_analysis` returns this, but we walk all results in case
 * future tools also produce charts.
 */
function extractCharts(results: ToolResult[] | undefined): string[] {
  if (!results) return [];
  const out: string[] = [];
  for (const r of results) {
    const resp = r.response as { charts?: unknown } | string | null;
    if (resp && typeof resp === "object" && Array.isArray((resp as any).charts)) {
      for (const c of (resp as { charts: unknown[] }).charts) {
        if (typeof c === "string" && c.length > 0) out.push(c);
      }
    }
  }
  return out;
}

export function Charts({ results }: { results: ToolResult[] | undefined }) {
  const charts = extractCharts(results);
  const [zoom, setZoom] = useState<string | null>(null);

  if (!charts.length) return null;

  return (
    <>
      <div
        className={cn(
          "grid gap-3",
          charts.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2",
        )}
      >
        {charts.map((b64, i) => (
          <motion.button
            key={i}
            type="button"
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.34, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -2 }}
            onClick={() => setZoom(b64)}
            className="group relative overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all hover:border-foreground/20 hover:shadow-md"
            aria-label="Open chart"
          >
            <img
              src={`data:image/png;base64,${b64}`}
              alt={`Chart ${i + 1}`}
              className="block h-auto w-full"
              loading="lazy"
            />
            <div className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-md bg-card/80 text-muted-foreground opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
              <Maximize2 className="h-3.5 w-3.5" />
            </div>
          </motion.button>
        ))}
      </div>

      {zoom && (
        <div
          onClick={() => setZoom(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-6 backdrop-blur-md"
          role="dialog"
        >
          <motion.img
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            src={`data:image/png;base64,${zoom}`}
            alt="Chart"
            className="max-h-[92vh] max-w-[92vw] rounded-xl border border-border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
