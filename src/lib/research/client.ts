import { supabase } from "@/integrations/supabase/client";
import type { ResearchEvent } from "./types";
import type { BrowsingDepth } from "./browsing";

export async function streamResearchSession(
  sessionId: string,
  onEvent: (event: ResearchEvent) => void,
  signal: AbortSignal,
  depth: BrowsingDepth = "deep",
): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session expired. Please sign in again.");

  let response: Response;
  try {
    response = await fetch("/api/research", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ sessionId, depth }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) return;
    throw new Error("Network problem — check your connection and try again.", { cause: error });
  }
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Research couldn't start. Please try again.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handleLine = (line: string) => {
    if (!line.trim()) return;
    let event: ResearchEvent;
    try {
      event = JSON.parse(line) as ResearchEvent;
    } catch {
      throw new Error("Research returned an unreadable update.");
    }
    onEvent(event);
    if (event.type === "error") throw new Error(event.message);
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) handleLine(line);
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleLine(buffer);
  } catch (error) {
    if (signal.aborted) return;
    throw error instanceof Error ? error : new Error("Research was interrupted.");
  }
}
