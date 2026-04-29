"use client";

import { ArrowUp, Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Textarea } from "@/components/ui/textarea";
import { BorderBeam } from "@/components/magicui/border-beam";
import { cn } from "@/lib/utils";

interface ComposerProps {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  busy: boolean;
  disabled?: boolean;
}

export function Composer({ value, onChange, onSend, busy, disabled }: ComposerProps) {
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (value.trim() && !busy) onSend();
    }
  };

  return (
    <div className="border-t border-border/60 bg-gradient-to-t from-background via-background/85 to-transparent px-4 pb-5 pt-3">
      <div className="mx-auto w-full max-w-3xl">
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-all focus-within:border-foreground focus-within:shadow-md">
          {busy && <BorderBeam size={140} duration={9} colorFrom="#C41230" colorTo="#E8C04A" />}
          <div className="flex items-end gap-2 px-2 py-1.5">
            <Textarea
              ref={taRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Ask Axiom — totals, comparisons, joins across sheets, charts…"
              rows={1}
              disabled={disabled}
              className="max-h-[180px] flex-1 px-2 py-2 text-[15px] leading-relaxed"
            />
            <button
              onClick={onSend}
              disabled={busy || !value.trim() || disabled}
              aria-label="Send"
              className={cn(
                "grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-brand text-white transition-all hover:bg-brand-dark active:scale-95",
                "disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground",
              )}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div className="mt-2 text-center text-[11px] font-medium text-muted-foreground">
          Powered by Gemini 2.5 Flash · pandas · Vertex AI
        </div>
      </div>
    </div>
  );
}
