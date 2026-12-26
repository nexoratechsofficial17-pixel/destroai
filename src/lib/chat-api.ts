import { supabase } from "@/integrations/supabase/client";
import type { ModelTier } from "./models";
import type { ChatToolMode } from "./chat-tools";
import type { ChatSearchSource } from "./research/chat-sources";

/** Streams an assistant reply. Calls onText with each new chunk. Throws Error with a friendly message. */
export async function streamReply(opts: {
  conversationId: string;
  content?: string;
  mode: "send" | "regenerate";
  model: ModelTier;
  toolMode?: ChatToolMode;
  signal: AbortSignal;
  onText: (t: string) => void;
  onSources?: (sources: ChatSearchSource[]) => void;
  /** Project instructions for this conversation, if any (additive). */
  projectContext?: string;
  /** Preferred reply language code, e.g. "hi" (additive). */
  language?: string;
  /** Ephemeral mode: caller-supplied history; server persists nothing (additive). */
  messages?: { role: "user" | "assistant"; content: string }[];
}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session expired. Please sign in again.");
  let res: Response;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        conversationId: opts.conversationId,
        content: opts.content,
        mode: opts.mode,
        model: opts.model,
        ...(opts.toolMode ? { toolMode: opts.toolMode } : {}),
        ...(opts.projectContext ? { projectContext: opts.projectContext } : {}),
        ...(opts.language ? { language: opts.language } : {}),
        ...(opts.messages ? { messages: opts.messages } : {}),
      }),
      signal: opts.signal,
    });
  } catch (e) {
    if (opts.signal.aborted) return;
    throw new Error("Network problem — check your connection and try again.");
  }
  if (!res.ok || !res.body) {
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(j?.error ?? "Something went wrong. Please try again.");
  }
  const sourceHeader = res.headers.get("x-destro-search-sources");
  if (sourceHeader && opts.onSources) {
    try {
      const sources: unknown = JSON.parse(decodeURIComponent(sourceHeader));
      if (Array.isArray(sources)) opts.onSources(sources.filter((s): s is ChatSearchSource => typeof s?.title === "string" && typeof s?.url === "string"));
    } catch { /* Ignore malformed optional metadata. */ }
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const errAt = buf.indexOf("\u0000ERR:");
      if (errAt >= 0) {
        opts.onText(buf.slice(0, errAt));
        throw new Error(buf.slice(errAt + 5).trim());
      }
      opts.onText(buf);
      buf = "";
    }
  } catch (e) {
    if (opts.signal.aborted) return;
    throw e instanceof Error ? e : new Error("The reply was interrupted.");
  }
}
