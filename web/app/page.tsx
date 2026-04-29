"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Topbar } from "@/components/topbar";
import { SourcesPanel } from "@/components/sources-panel";
import { ChatCanvas } from "@/components/chat-canvas";
import { Composer } from "@/components/composer";
import { createSession, streamChat } from "@/lib/api";
import type { ChatMessage, DataSource } from "@/lib/types";

function buildLoadInstruction(sources: DataSource[]): string {
  // Tell the agent to load the new sources before answering.
  const lines = sources.map((s) => {
    const tool = s.kind === "csv" ? "load_csv" : "load_excel";
    return `- ${tool}("${s.uri}")`;
  });
  return [
    "I've added the following data source(s). Please load them now and confirm what's in each:",
    ...lines,
  ].join("\n");
}

export default function Home() {
  const [sources, setSources] = useState<DataSource[]>([]);
  const [pendingSources, setPendingSources] = useState<DataSource[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const userIdRef = useRef<string>(`user-${Math.random().toString(36).slice(2, 10)}`);

  // Lazy session creation
  const ensureSession = useCallback(async (): Promise<string> => {
    if (sessionId) return sessionId;
    const res = await createSession(userIdRef.current);
    setSessionId(res.session_id);
    return res.session_id;
  }, [sessionId]);

  // Send a message
  const send = useCallback(
    async (raw?: string) => {
      const text = (raw ?? input).trim();
      if (!text || busy) return;

      // If there are newly added sources, prepend a system-style instruction.
      let prefix = "";
      if (pendingSources.length) {
        prefix = buildLoadInstruction(pendingSources) + "\n\nThen: ";
        setPendingSources([]);
      }
      const fullMessage = prefix + text;

      setInput("");
      const userMsg: ChatMessage = {
        id: `m-${Date.now()}-u`,
        role: "user",
        text,
        createdAt: Date.now(),
      };
      setMessages((m) => [...m, userMsg]);
      setBusy(true);

      const assistantMsg: ChatMessage = {
        id: `m-${Date.now()}-a`,
        role: "assistant",
        text: "",
        toolCalls: [],
        toolResults: [],
        createdAt: Date.now(),
      };
      setMessages((m) => [...m, assistantMsg]);

      try {
        const sid = await ensureSession();
        await streamChat(
          { sessionId: sid, userId: userIdRef.current, message: fullMessage },
          {
            onText: (chunk) => {
              setMessages((curr) =>
                curr.map((m) =>
                  m.id === assistantMsg.id ? { ...m, text: m.text + chunk } : m,
                ),
              );
            },
            onTool: (call) => {
              setMessages((curr) =>
                curr.map((m) =>
                  m.id === assistantMsg.id
                    ? { ...m, toolCalls: [...(m.toolCalls ?? []), call] }
                    : m,
                ),
              );
            },
            onToolResult: (result) => {
              setMessages((curr) =>
                curr.map((m) =>
                  m.id === assistantMsg.id
                    ? { ...m, toolResults: [...(m.toolResults ?? []), result] }
                    : m,
                ),
              );
            },
            onError: (err) => {
              setMessages((curr) =>
                curr.map((m) =>
                  m.id === assistantMsg.id
                    ? { ...m, text: m.text + `\n\n⚠️ ${err}` }
                    : m,
                ),
              );
            },
          },
        );
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Unknown error";
        setMessages((curr) =>
          curr.map((m) =>
            m.id === assistantMsg.id
              ? { ...m, text: m.text + `\n\n⚠️ ${msg}` }
              : m,
          ),
        );
      } finally {
        setBusy(false);
      }
    },
    [busy, input, pendingSources, ensureSession],
  );

  const addSource = useCallback((s: DataSource) => {
    setSources((curr) => {
      if (curr.some((x) => x.uri === s.uri)) return curr;
      return [...curr, s];
    });
    setPendingSources((curr) => {
      if (curr.some((x) => x.uri === s.uri)) return curr;
      return [...curr, s];
    });
  }, []);

  const clearChat = useCallback(() => {
    setMessages([]);
    setSessionId(null);
    setPendingSources(sources); // re-load on next message in the new session
  }, [sources]);

  // Hot-reload safety: avoid duplicate effect calls in dev
  useEffect(() => {
    // noop — kept so future telemetry can hook in
  }, []);

  return (
    <div className="flex h-screen flex-col bg-background">
      <Topbar />
      <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-[300px_minmax(0,1fr)]">
        <SourcesPanel sources={sources} onAddSource={addSource} onClear={clearChat} />
        <main className="flex min-h-0 flex-col">
          <ChatCanvas messages={messages} busy={busy} onPrefill={(t) => setInput(t)} />
          <Composer
            value={input}
            onChange={setInput}
            onSend={() => send()}
            busy={busy}
          />
        </main>
      </div>
    </div>
  );
}
