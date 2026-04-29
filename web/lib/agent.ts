/**
 * Backend dispatcher.
 *
 * Single switch: `AGENT_ENGINE_RESOURCE_NAME`.
 *   - Set   → talk to the deployed Vertex Agent Engine (remote).
 *   - Unset → fall back to a locally-running `agents-cli playground`
 *             (defaults to http://localhost:8000; override with LOCAL_AGENT_URL).
 *
 * Both backends present the same shape to the UI: createSession() and
 * streamQuery() that returns a ReadableStream of SSE frames.
 */

import {
  createSession as createRemoteSession,
  isConfigured as isRemoteConfigured,
  streamQuery as streamRemoteQuery,
} from "@/lib/agent-engine";
import {
  createLocalSession,
  localStreamQuery,
} from "@/lib/local-agent";

export type Mode = "local" | "remote";

export function currentMode(): Mode {
  return isRemoteConfigured() ? "remote" : "local";
}

export async function createSession(userId: string): Promise<{ id: string; mode: Mode }> {
  if (currentMode() === "remote") {
    const r = await createRemoteSession(userId);
    return { id: r.id, mode: "remote" };
  }
  const r = await createLocalSession(userId);
  return { id: r.id, mode: "local" };
}

export async function streamQuery(params: {
  userId: string;
  sessionId: string;
  message: string;
}): Promise<{ stream: ReadableStream<Uint8Array>; mode: Mode }> {
  if (currentMode() === "remote") {
    return { stream: await streamRemoteQuery(params), mode: "remote" };
  }
  return { stream: await localStreamQuery(params), mode: "local" };
}
