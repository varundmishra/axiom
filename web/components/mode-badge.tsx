"use client";

import { useEffect, useState } from "react";
import { fetchHealth } from "@/lib/api";
import type { ModeInfo } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ModeBadge() {
  const [info, setInfo] = useState<ModeInfo | null>(null);

  useEffect(() => {
    let alive = true;
    fetchHealth()
      .then((r) => alive && setInfo(r))
      .catch(() => alive && setInfo({ mode: "error" }));
    return () => {
      alive = false;
    };
  }, []);

  const mode = info?.mode ?? "uninitialised";
  const dotColor =
    mode === "local"
      ? "bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.18)]"
      : mode === "remote"
      ? "bg-sky-500 shadow-[0_0_0_3px_rgba(14,165,233,0.18)]"
      : mode === "error"
      ? "bg-rose-500 shadow-[0_0_0_3px_rgba(244,63,94,0.18)]"
      : "bg-muted-foreground animate-pulse-dot";

  const label =
    mode === "local"
      ? "Local"
      : mode === "remote"
      ? "Agent Engine"
      : mode === "error"
      ? "Error"
      : "Connecting";

  return (
    <div
      title={info?.init_error ?? ""}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dotColor)} />
      <span>{label}</span>
    </div>
  );
}
