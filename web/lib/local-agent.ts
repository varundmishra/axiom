/**
 * Local-agent client.
 *
 * Talks to a locally-running `agents-cli playground` (or `adk web`), which
 * exposes the same REST + SSE API the ADK dev UI uses.
 *
 *   POST /apps/<appName>/users/<user>/sessions   → create a session
 *   POST /run_sse                                → stream chat events as SSE
 *
 * Activated by setting LOCAL_AGENT_URL (e.g. http://localhost:8000) in the
 * Next environment. Use it for end-to-end UI iteration without deploying.
 */

// Defaults to the standard `agents-cli playground` address. Override with
// LOCAL_AGENT_URL if it runs elsewhere (different port, container, etc.).
const LOCAL_URL = (process.env.LOCAL_AGENT_URL ?? "http://localhost:8000").replace(/\/+$/, "");
// Defaults to "axiom" because the agent package directory is `axiom/`.
// Override with LOCAL_AGENT_APP_NAME if your playground reports a different name.
const APP_NAME = process.env.LOCAL_AGENT_APP_NAME ?? "axiom";

export function localUrl(): string {
  return LOCAL_URL;
}

export async function createLocalSession(userId: string): Promise<{ id: string }> {
  const url = `${localUrl()}/apps/${APP_NAME}/users/${encodeURIComponent(userId)}/sessions`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`local createSession failed: ${res.status} ${text.slice(0, 400)}`);
  }
  const data = await res.json();
  const id = data?.id ?? data?.session_id ?? data?.session?.id;
  if (!id) {
    throw new Error(`local createSession: no session id in response: ${JSON.stringify(data).slice(0, 400)}`);
  }
  return { id };
}

export async function localStreamQuery(params: {
  userId: string;
  sessionId: string;
  message: string;
}): Promise<ReadableStream<Uint8Array>> {
  const url = `${localUrl()}/run_sse`;
  const body = JSON.stringify({
    appName: APP_NAME,
    userId: params.userId,
    sessionId: params.sessionId,
    newMessage: {
      role: "user",
      parts: [{ text: params.message }],
    },
    streaming: false,
  });
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body,
  });
  if (!res.ok || !res.body) {
    const text = res.body ? await res.text() : "(no body)";
    throw new Error(`local streamQuery failed: ${res.status} ${text.slice(0, 400)}`);
  }
  return res.body;
}
