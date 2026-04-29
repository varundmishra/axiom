/**
 * Vertex AI Agent Engine client.
 *
 * Uses Application Default Credentials (ADC):
 *   - Locally: `gcloud auth application-default login`
 *   - On Cloud Run: the service's runtime service account (must have
 *     `roles/aiplatform.user`).
 *
 * Calls the Reasoning Engines REST API directly so we don't pull in the
 * full Vertex Node SDK for two endpoints.
 */

import { GoogleAuth } from "google-auth-library";

const RESOURCE = process.env.AGENT_ENGINE_RESOURCE_NAME ?? "";
const REGION = process.env.GCP_REGION ?? "us-central1";

const auth = new GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/cloud-platform"],
});

function endpointHost(): string {
  // Reasoning Engines live in regional endpoints, except `global`.
  return REGION === "global"
    ? "https://aiplatform.googleapis.com"
    : `https://${REGION}-aiplatform.googleapis.com`;
}

async function authedHeaders(): Promise<Record<string, string>> {
  const client = await auth.getClient();
  const token = await client.getAccessToken();
  if (!token.token) throw new Error("Failed to obtain GCP access token");
  return {
    Authorization: `Bearer ${token.token}`,
    "Content-Type": "application/json",
  };
}

export function isConfigured(): boolean {
  return Boolean(RESOURCE);
}

export function resourceName(): string {
  if (!RESOURCE) {
    throw new Error(
      "AGENT_ENGINE_RESOURCE_NAME is not set — deploy the agent first via " +
        "deployment/deploy_agent_engine.sh and set the env var.",
    );
  }
  return RESOURCE;
}

/**
 * Create a chat session against the deployed AgentEngineApp.
 */
export async function createSession(userId: string): Promise<{ id: string }> {
  const url = `${endpointHost()}/v1/${resourceName()}:query`;
  const body = JSON.stringify({
    classMethod: "async_create_session",
    input: { user_id: userId },
  });
  const res = await fetch(url, {
    method: "POST",
    headers: await authedHeaders(),
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`createSession failed: ${res.status} ${text.slice(0, 400)}`);
  }
  const data = await res.json();
  // The shape is { output: { id: "...", user_id: "...", ... } }
  const id = data?.output?.id ?? data?.id ?? data?.session?.id;
  if (!id) throw new Error(`createSession: no session id in response: ${JSON.stringify(data).slice(0, 400)}`);
  return { id };
}

/**
 * Stream a chat reply. Returns a Web ReadableStream of NDJSON lines from the
 * Agent Engine streamQuery endpoint, suitable for piping to the browser as SSE.
 */
export async function streamQuery(params: {
  userId: string;
  sessionId: string;
  message: string;
}): Promise<ReadableStream<Uint8Array>> {
  const url = `${endpointHost()}/v1/${resourceName()}:streamQuery?alt=sse`;
  const body = JSON.stringify({
    classMethod: "async_stream_query",
    input: {
      user_id: params.userId,
      session_id: params.sessionId,
      message: params.message,
    },
  });
  const res = await fetch(url, {
    method: "POST",
    headers: await authedHeaders(),
    body,
  });
  if (!res.ok || !res.body) {
    const text = res.body ? await res.text() : "(no body)";
    throw new Error(`streamQuery failed: ${res.status} ${text.slice(0, 400)}`);
  }
  return res.body;
}
