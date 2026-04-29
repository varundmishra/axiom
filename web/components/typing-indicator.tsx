"use client";

import { motion } from "framer-motion";

export function TypingIndicator({ label = "Analysing" }: { label?: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-md bg-brand text-xs font-semibold text-white">A</div>
      <div className="rounded-xl rounded-bl-sm border border-border bg-card px-3.5 py-2.5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <span className="flex items-center gap-1">
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-brand"
                animate={{ opacity: [0.4, 1, 0.4], y: [0, -3, 0] }}
                transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.16 }}
              />
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}
