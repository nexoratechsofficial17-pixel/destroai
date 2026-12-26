export const CHAT_TOOL_MODES = ["auto", "web", "school", "documents", "workflow"] as const;
export type ChatToolMode = (typeof CHAT_TOOL_MODES)[number];

export function isChatToolMode(value: unknown): value is ChatToolMode {
  return typeof value === "string" && (CHAT_TOOL_MODES as readonly string[]).includes(value);
}

export function selectChatTool(mode: ChatToolMode) {
  try { localStorage.setItem("destro-chat-tool", mode); } catch { /* storage unavailable */ }
  window.dispatchEvent(new CustomEvent("destro-chat-tool-change", { detail: mode }));
}
