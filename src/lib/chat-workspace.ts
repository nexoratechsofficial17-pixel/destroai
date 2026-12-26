export type WorkspaceTask = { id: string; title: string; done: boolean; due: string };
export type ChatWorkspace = {
  tasks: WorkspaceTask[];
  canvas: string;
  memory: string;
  studyTopic: string;
  studyDone: boolean;
  readReplies: boolean;
};

export const emptyWorkspace = (): ChatWorkspace => ({
  tasks: [], canvas: "", memory: "", studyTopic: "", studyDone: false, readReplies: false,
});

export function workspaceId(): string {
  return globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + "-" + Math.random().toString(36).slice(2);
}

export function workspaceKey(user: string, conversation: string): string {
  return "destro-workspace:" + user + ":" + conversation;
}

export function parseWorkspace(raw: string | null): ChatWorkspace {
  const base = emptyWorkspace();
  if (!raw) return base;
  try {
    const value = JSON.parse(raw) as Partial<ChatWorkspace>;
    return {
      tasks: Array.isArray(value.tasks) ? value.tasks.filter((t) =>
        t && typeof t.id === "string" && typeof t.title === "string" &&
        typeof t.done === "boolean" && typeof t.due === "string") : [],
      canvas: typeof value.canvas === "string" ? value.canvas : "",
      memory: typeof value.memory === "string" ? value.memory : "",
      studyTopic: typeof value.studyTopic === "string" ? value.studyTopic : "",
      studyDone: value.studyDone === true,
      readReplies: value.readReplies === true,
    };
  } catch { return base; }
}

export function checklistItems(text: string): string[] {
  return [...new Set(text.split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^\s*[-*]\s+\[[ xX]\]\s+(.+?)\s*$/);
    return match?.[1] ? [match[1].slice(0, 240)] : [];
  }))].slice(0, 50);
}

export function responseSources(text: string): { title: string; url: string }[] {
  const seen = new Set<string>();
  const sources: { title: string; url: string }[] = [];
  for (const match of text.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
    if (!match[1] || !match[2]) continue;
    try {
      const url = new URL(match[2]);
      if (seen.has(url.href)) continue;
      seen.add(url.href);
      sources.push({ title: match[1], url: url.href });
    } catch { /* ignore malformed links */ }
  }
  return sources.slice(0, 12);
}

export function firstCodeBlock(text: string): string | undefined {
  return text.match(/\x60\x60\x60[^\n]*\n([\s\S]*?)\x60\x60\x60/)?.[1]?.replace(/\n$/, "");
}
