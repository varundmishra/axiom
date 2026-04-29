/**
 * Chat route — proxies to whichever agent backend is configured (local
 * playground or deployed Agent Engine), normalises the upstream SSE into the
 * UI's {text, tool, tool_result, error} event shape.
 */

import { NextRequest } from "next/server";
import { streamQuery } from "@/lib/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    session_id?: string;
    user_id?: string;
    message?: string;
  };
  const sessionId = body.session_id ?? "";
  const userId = body.user_id ?? "anon";
  const message = (body.message ?? "").trim();

  if (!sessionId) return jsonError("session_id required", 400);
  if (!message) return jsonError("message required", 400);

  let upstream: ReadableStream<Uint8Array>;
  try {
    const res = await streamQuery({ userId, sessionId, message });
    upstream = res.stream;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "unknown";
    return sseError(msg);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      const reader = upstream.getReader();
      let buffer = "";
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          // Both backends speak SSE: frames separated by blank lines, each
          // frame's payload prefixed with "data: ".
          const records = buffer.split("\n\n");
          buffer = records.pop() ?? "";
          for (const record of records) {
            const dataLines = record
              .split("\n")
              .filter((l) => l.startsWith("data: "))
              .map((l) => l.slice(6).trim())
              .filter(Boolean);
            for (const line of dataLines) {
              let parsed: any;
              try {
                parsed = JSON.parse(line);
              } catch {
                continue;
              }
              for (const evt of normaliseEvent(parsed)) send(evt);
            }
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "stream error";
        send({ error: msg });
      } finally {
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function sseError(message: string) {
  const body =
    `data: ${JSON.stringify({ error: message })}\n\n` + `data: [DONE]\n\n`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}

/**
 * Translate an ADK Event JSON blob into UI events {text, tool, tool_result}.
 * Same shape from `agents-cli playground` and `vertex agent_engine streamQuery`.
 */
function normaliseEvent(evt: any): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const parts = evt?.content?.parts ?? [];
  for (const part of parts) {
    if (typeof part?.text === "string" && part.text.length > 0) {
      out.push({ text: part.text });
    }
    const fc = part?.function_call;
    if (fc?.name) {
      out.push({ tool: { name: fc.name, args: fc.args ?? {} } });
    }
    const fr = part?.function_response;
    if (fr?.name) {
      out.push({
        tool_result: {
          name: fr.name,
          response: truncate(fr.response),
        },
      });
    }
  }
  return out;
}

function truncate(value: unknown, maxLen = 1200): unknown {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "charts") {
        out[k] = Array.isArray(v) ? v.slice(0, 6) : v;
      } else {
        out[k] = truncate(v, maxLen);
      }
    }
    return out;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((v) => truncate(v, maxLen));
  }
  let s: string;
  try {
    s = JSON.stringify(value);
  } catch {
    s = String(value);
  }
  if (s && s.length > maxLen) {
    return `${s.slice(0, maxLen)}… [truncated ${s.length - maxLen} chars]`;
  }
  return value;
}
