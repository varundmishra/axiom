import Image from "next/image";
import { ModeBadge } from "@/components/mode-badge";
import { ThemeToggle } from "@/components/theme-toggle";

export function Topbar() {
  return (
    <header className="sticky top-0 z-30 flex h-[64px] items-center justify-between border-b border-border bg-background/70 px-5 backdrop-blur-xl">
      <div className="flex items-center gap-3">
        <Image
          src="/cymbal_logo.png"
          alt="Cymbal"
          width={120}
          height={31}
          className="h-7 w-auto dark:invert dark:brightness-0 dark:opacity-90"
          priority
        />
        <span aria-hidden className="h-6 w-px bg-border" />
        <div className="flex items-center gap-2 leading-tight">
          <span className="font-display text-[22px] font-medium tracking-tight text-foreground">
            Axiom
          </span>
          <span className="hidden sm:inline text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Multi-sheet · zero hallucinations
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <ModeBadge />
        <ThemeToggle />
      </div>
    </header>
  );
}
