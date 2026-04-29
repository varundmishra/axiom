export type Role = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  text: string;
  toolCalls?: ToolCall[];
  toolResults?: ToolResult[];
  createdAt: number;
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  name: string;
  response: unknown;
}

export interface DataSource {
  source_id: string;
  uri: string;
  name: string;
  kind: "csv" | "excel" | "gcs";
  sheets?: string[];
  rows?: number;
  columns?: number;
}

export interface ModeInfo {
  mode: "local" | "remote" | "error" | "uninitialised";
  init_error?: string;
}
