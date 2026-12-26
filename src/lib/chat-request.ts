import { isModelTier, type ModelTier } from "./models";
import { isChatToolMode, type ChatToolMode } from "./chat-tools";

/** Shared DTO for POST /api/chat. Browser-safe: no secrets, no server-only imports. */
export type ChatRequestBody = {
  conversationId: string;
  content?: string;
  mode: "send" | "regenerate";
  model: ModelTier;
  /** Project instructions injected into the system prompt for this turn (optional, additive). */
  projectContext?: string;
  /** Ephemeral chats: caller-supplied history, nothing is persisted (optional, additive). */
  messages?: ChatMessage[];
  /** Preferred reply language code (e.g. "hi", "te"); validated against the allowlist in the route. */
  language?: string;
  toolMode?: ChatToolMode;
};

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/**
 * Parse + validate the raw JSON body of POST /api/chat.
 * Returns null for anything malformed so the route can answer 400.
 * Kept in src/lib (per AGENTS.md) so the server route stays a thin streaming endpoint.
 */
export function parseChatRequestBody(raw: string): ChatRequestBody | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const b = parsed as Record<string, unknown>;
  if (typeof b["conversationId"] !== "string" || !b["conversationId"]) return null;
  if (b["mode"] !== "send" && b["mode"] !== "regenerate") return null;
  if (!isModelTier(b["model"])) return null;

  const body: ChatRequestBody = {
    conversationId: b["conversationId"],
    mode: b["mode"],
    model: b["model"],
  };
  if (typeof b["content"] === "string") body.content = b["content"];
  if (isChatToolMode(b["toolMode"])) body.toolMode = b["toolMode"];
  if (typeof b["projectContext"] === "string" && b["projectContext"].trim())
    body.projectContext = b["projectContext"].trim().slice(0, 4000);
  if (typeof b["language"] === "string" && b["language"].trim() && b["language"].trim().length <= 8)
    body.language = b["language"].trim();
  if (b["messages"] !== undefined) {
    if (!Array.isArray(b["messages"]) || b["messages"].length > 60) return null;
    const parsed: ChatMessage[] = [];
    for (const item of b["messages"]) {
      if (typeof item !== "object" || item === null) return null;
      const m = item as Record<string, unknown>;
      if (m["role"] !== "user" && m["role"] !== "assistant") return null;
      if (typeof m["content"] !== "string") return null;
      parsed.push({ role: m["role"], content: m["content"].slice(0, 200_000) });
    }
    body.messages = parsed;
  }
  return body;
}
