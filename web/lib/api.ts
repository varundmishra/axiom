import type { ModeInfo } from "@/lib/types";

export async function fetchHealth(): Promise<ModeInfo> {
  const res = await fetch("/api/health");
  return res.json();
}

export async function createSession(userId: string): Promise<{ session_id: string; mode: string }> {
  const res = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId }),
  });
  if (!res.ok) throw new Error(`session failed: ${res.status}`);
  return res.json();
}

export async function uploadFile(file: File): Promise<{ uri: string; name: string; kind: string }> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `upload failed: ${res.status}`);
  }
  return res.json();
}

export interface ChatStreamCallbacks {
  onText: (chunk: string) => void;
  onTool?: (call: { name: string; args: Record<string, unknown> }) => void;
  onToolResult?: (result: { name: string; response: unknown }) => void;
  onError?: (msg: string) => void;
  onDone?: () => void;
  signal?: AbortSignal;
}

export async function streamChat(
  params: { sessionId: string; userId: string; message: string },
  cb: ChatStreamCallbacks,
): Promise<void> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: params.sessionId,
      user_id: params.userId,
      message: params.message,
    }),
    signal: cb.signal,
  });
  if (!res.ok || !res.body) {
    cb.onError?.(`chat failed: ${res.status}`);
    cb.onDone?.();
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const evt of events) {
      const line = evt.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      const payload = line.slice(6).trim();
      if (payload === "[DONE]") {
        cb.onDone?.();
        return;
      }
      try {
        const parsed = JSON.parse(payload);
        if (parsed.text) cb.onText(parsed.text);
        if (parsed.tool) cb.onTool?.(parsed.tool);
        if (parsed.tool_result) cb.onToolResult?.(parsed.tool_result);
        if (parsed.error) cb.onError?.(parsed.error);
      } catch {
        // ignore
      }
    }
  }
  cb.onDone?.();
}
