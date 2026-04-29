"use client";

import { motion } from "framer-motion";
import { BlurFade } from "@/components/magicui/blur-fade";
import { AnimatedShinyText } from "@/components/magicui/animated-shiny-text";
import { DotPattern } from "@/components/magicui/dot-pattern";
import { cn } from "@/lib/utils";

const SUGGESTIONS = [
  "What sheets are loaded and what columns does each have?",
  "Show me the top 10 rows by revenue across every sheet",
  "Summarise the data — counts, totals, key columns",
  "Find any duplicate or missing values per column",
];

export function Hero({ onPrefill }: { onPrefill: (text: string) => void }) {
  return (
    <div className="relative mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center gap-7 px-6 py-16 text-center">
      <DotPattern
        className={cn(
          "[mask-image:radial-gradient(420px_circle_at_center,white,transparent)] opacity-40",
        )}
      />

      <BlurFade delay={0.05}>
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] backdrop-blur">
          <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-brand" />
          <AnimatedShinyText className="!mx-0">Ready when you are</AnimatedShinyText>
        </div>
      </BlurFade>

      <BlurFade delay={0.12}>
        <h1 className="font-display text-5xl font-normal leading-[1.02] tracking-[-0.02em] text-foreground sm:text-6xl">
          Ask anything{" "}
          <em className="text-brand" style={{ fontVariationSettings: "'opsz' 144, 'SOFT' 100" }}>
            about your data.
          </em>
        </h1>
      </BlurFade>

      <BlurFade delay={0.22}>
        <p className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground">
          Upload a CSV or Excel workbook on the left — or paste a{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.8em] text-brand">gs://</code>{" "}
          URI — then ask questions in plain English. Every answer comes from real pandas code,
          not guesses.
        </p>
      </BlurFade>

      <BlurFade delay={0.34}>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {SUGGESTIONS.map((q, i) => (
            <motion.button
              key={q}
              onClick={() => onPrefill(q)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              transition={{ type: "spring", stiffness: 400, damping: 22 }}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              style={{ transitionDelay: `${i * 70 + 380}ms` }}
              className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground shadow-sm hover:border-brand hover:bg-brand-soft hover:text-brand"
            >
              {q}
            </motion.button>
          ))}
        </div>
      </BlurFade>
    </div>
  );
}
