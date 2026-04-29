"use client";

import { motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ChevronRight, Wrench, Table } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/lib/types";
import { Charts } from "@/components/charts";

export function ChatMessageView({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={cn("flex w-full gap-3", isUser && "flex-row-reverse")}
    >
      <div
        className={cn(
          "grid h-8 w-8 flex-shrink-0 place-items-center rounded-md text-xs font-semibold",
          isUser ? "bg-muted text-muted-foreground" : "bg-brand text-white",
        )}
      >
        {isUser ? "U" : "A"}
      </div>
      <div className={cn("max-w-[calc(100%-3rem)] min-w-0 flex flex-col gap-2", isUser && "items-end")}>
        {!isUser && message.toolCalls && message.toolCalls.length > 0 && (
          <ToolStrip calls={message.toolCalls} results={message.toolResults} />
        )}
        {!isUser && <Charts results={message.toolResults} />}
        {message.text && (
          <div
            className={cn(
              "rounded-xl px-4 py-2.5 text-sm leading-relaxed",
              isUser
                ? "rounded-br-sm bg-foreground text-background"
                : "prose-msg rounded-bl-sm border border-border bg-card text-foreground shadow-sm",
            )}
          >
            {isUser ? (
              <span className="whitespace-pre-wrap">{message.text}</span>
            ) : (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.text}</ReactMarkdown>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}

function ToolStrip({
  calls,
  results,
}: {
  calls: NonNullable<ChatMessage["toolCalls"]>;
  results?: ChatMessage["toolResults"];
}) {
  return (
    <div className="space-y-1">
      {calls.map((c, i) => (
        <ToolCallRow key={i} call={c} result={results?.[i]} />
      ))}
    </div>
  );
}

function ToolCallRow({
  call,
  result,
}: {
  call: { name: string; args: Record<string, unknown> };
  result?: { name: string; response: unknown };
}) {
  const [open, setOpen] = useState(false);
  const label =
    call.name === "load_csv"
      ? "Loaded CSV"
      : call.name === "load_excel"
      ? "Loaded workbook"
      : call.name === "list_data_sources"
      ? "Listed sources"
      : call.name === "get_schema"
      ? "Inspected schema"
      : call.name === "run_analysis"
      ? "Ran pandas analysis"
      : call.name;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-muted/40 text-xs">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-muted-foreground hover:text-foreground"
      >
        <Wrench className="h-3 w-3 text-brand" />
        <span className="font-medium">{label}</span>
        <code className="font-mono text-[10.5px] text-muted-foreground/70">{call.name}</code>
        <ChevronRight
          className={cn(
            "ml-auto h-3 w-3 transition-transform",
            open && "rotate-90",
          )}
        />
      </button>
      {open && (
        <div className="space-y-2 border-t border-border/60 bg-card px-3 py-2 text-[11px]">
          {Object.keys(call.args || {}).length > 0 && (
            <div>
              <div className="mb-1 font-semibold text-muted-foreground">Args</div>
              <pre className="overflow-x-auto rounded bg-muted/60 p-2 font-mono text-[10.5px] text-foreground">
                {JSON.stringify(call.args, null, 2)}
              </pre>
            </div>
          )}
          {result && (
            <div>
              <div className="mb-1 flex items-center gap-1 font-semibold text-muted-foreground">
                <Table className="h-3 w-3" /> Result
              </div>
              <pre className="max-h-60 overflow-auto rounded bg-muted/60 p-2 font-mono text-[10.5px] text-foreground">
                {typeof result.response === "string"
                  ? result.response
                  : JSON.stringify(result.response, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
