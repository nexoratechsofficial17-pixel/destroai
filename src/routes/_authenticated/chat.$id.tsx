import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, Check, Copy, FileText, Pencil, RefreshCw, PanelRightOpen, Volume2, ListPlus, BookOpen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { messagesQuery, conversationsQuery } from "@/lib/queries";
import { streamReply } from "@/lib/chat-api";
import { isChatToolMode, type ChatToolMode } from "@/lib/chat-tools";
import { isModelTier, type ModelTier } from "@/lib/models";
import { formatMessageWithAttachments, parseMessageAttachments } from "@/lib/attachments";
import { Composer } from "@/components/composer";
import { Markdown } from "@/components/markdown";
import { DestroMark } from "@/components/destro-logo";
import { ThinkingOrb } from "@/components/thinking-orb";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useModelChoice } from "@/lib/use-default-model";
import { projectContextForConversation } from "@/lib/projects";
import { ChatWorkspacePanel, speakReply, useChatWorkspace, type WorkspaceTab } from "@/components/chat-workspace";
import { checklistItems, firstCodeBlock, responseSources, workspaceId } from "@/lib/chat-workspace";

export const Route = createFileRoute("/_authenticated/chat/$id")({
  component: ChatPage,
});

function ChatPage() {
  const { id } = Route.useParams();
  return <ChatView key={id} id={id} />;
}

type Msg = { id: string; role: string; content: string };

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function ChatView({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data: messages, isLoading, error, refetch: reloadMessages } = useQuery(messagesQuery(id));
  const { data: convos } = useQuery(conversationsQuery);
  const convo = convos?.find((c) => c.id === id);
  const [model, setModel] = useModelChoice(convo?.model);
  const [optimistic, setOptimistic] = useState<Msg | null>(null);
  const [streamText, setStreamText] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [failedDraft, setFailedDraft] = useState<{ text: string; mode: ChatToolMode; message: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const [atBottom, setAtBottom] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const startedPending = useRef(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("destro-failed:" + id);
      if (!raw) return;
      const draft = JSON.parse(raw) as { text?: unknown; mode?: unknown; message?: unknown };
      if (typeof draft.text === "string" && isChatToolMode(draft.mode))
        setFailedDraft({ text: draft.text, mode: draft.mode, message: typeof draft.message === "string" ? draft.message : "The message could not be sent." });
    } catch { /* storage unavailable */ }
  }, [id]);

  // Project instructions for this conversation, if it belongs to a project.
  const [uid, setUid] = useState<string | null>(null);
  const { workspace, update: updateWorkspace, ready: workspaceReady, sharedMemory } = useChatWorkspace(uid, id);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab | null>(null);
  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (alive) setUid(data.user?.id ?? null);
    });
    return () => {
      alive = false;
    };
  }, []);
  const projectContext = useMemo(() => {
    const base = uid ? projectContextForConversation(uid, id) : undefined;
    const memory = workspace.memory.trim();
    return [base, memory ? "Workspace memory:\n" + memory : undefined].filter(Boolean).join("\n\n").slice(0, 4000) || undefined;
  }, [uid, id, workspace.memory]);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  const pinToBottom = useCallback(() => {
    atBottomRef.current = true;
    setAtBottom(true);
    scrollToBottom();
  }, [scrollToBottom]);

  const run = useCallback(
    async (mode: "send" | "regenerate", content?: string, tier: ModelTier = model, toolMode: ChatToolMode = "auto", voice = false) => {
      const ac = new AbortController();
      abortRef.current = ac;
      setStreaming(true);
      setStreamText("");
      if (mode === "send" && content) {
        setOptimistic({ id: "pending", role: "user", content });
        atBottomRef.current = true;
        setAtBottom(true);
      }
      if (mode === "regenerate") {
        qc.setQueryData(messagesQuery(id).queryKey, (old) => {
          if (!old?.length || old[old.length - 1]?.role !== "assistant") return old;
          return old.slice(0, -1);
        });
      }
      let reply = "";
      try {
        await streamReply({
          conversationId: id,
          ...(content !== undefined ? { content } : {}),
          mode,
          model: tier,
          toolMode,
          signal: ac.signal,
          onText: (t) => { reply += t; setStreamText((s) => (s ?? "") + t); },
          ...(projectContext ? { projectContext } : {}),
        });
        if (workspace.readReplies && !voice && reply && !ac.signal.aborted) void speakReply(reply);
        if (!ac.signal.aborted) {
          setFailedDraft(null);
          try { sessionStorage.removeItem("destro-failed:" + id); } catch { /* storage unavailable */ }
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : "Something went wrong.";
        toast.error(message);
        if (mode === "send" && content) {
          const draft = { text: content, mode: toolMode, message };
          setFailedDraft(draft);
          try { sessionStorage.setItem("destro-failed:" + id, JSON.stringify(draft)); } catch { /* storage unavailable */ }
        }
      } finally {
        // Give the server a moment to persist the reply after a stop.
        if (ac.signal.aborted) await new Promise((r) => setTimeout(r, 600));
        await qc.invalidateQueries({ queryKey: ["messages", id] });
        qc.invalidateQueries({ queryKey: ["conversations"] });
        setOptimistic(null);
        setStreamText(null);
        setStreaming(false);
        abortRef.current = null;
      }
      return ac.signal.aborted ? "" : reply;
    },
    [id, model, qc, projectContext, workspace.readReplies],
  );

  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (startedPending.current) return;
    const key = `destro-pending:${id}`;
    if (!sessionStorage.getItem(key)) return;
    // Defer so a dev double-mount (which aborts in-flight requests) doesn't kill the first message.
    const t = setTimeout(() => {
      const raw = sessionStorage.getItem(key);
      if (!raw || startedPending.current) return;
      startedPending.current = true;
      sessionStorage.removeItem(key);
      try {
        const p = JSON.parse(raw) as { text: string; model: string; toolMode?: unknown };
        runRef.current("send", p.text, isModelTier(p.model) ? p.model : "balanced", isChatToolMode(p.toolMode) ? p.toolMode : "auto");
      } catch {
        /* ignore malformed pending entry */
      }
    }, 50);
    return () => clearTimeout(t);
  }, [id]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Smart auto-scroll: follow new content only while the reader is at the bottom.
  useEffect(() => {
    if (!atBottomRef.current) return;
    scrollToBottom();
  }, [messages?.length, streamText, optimistic, scrollToBottom]);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (near !== atBottomRef.current) {
      atBottomRef.current = near;
      setAtBottom(near);
    }
  }, []);

  const jumpToLatest = useCallback(() => {
    const el = scrollRef.current;
    if (el)
      el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    atBottomRef.current = true;
    setAtBottom(true);
  }, []);

  async function saveEdit(msg: Msg) {
    const original = (messages ?? []).find((x) => x.id === msg.id) ?? msg;
    const { attachments } = parseMessageAttachments(original.content);
    const built = formatMessageWithAttachments(editVal, attachments);
    if (!built) return;
    setEditing(null);
    const { data: m } = await supabase
      .from("messages")
      .select("created_at")
      .eq("id", msg.id)
      .single();
    if (!m) {
      toast.error("Couldn't edit that message.");
      return;
    }
    const { error: delErr } = await supabase
      .from("messages")
      .delete()
      .eq("conversation_id", id)
      .gte("created_at", m.created_at);
    if (delErr) {
      toast.error("Couldn't edit that message.");
      return;
    }
    qc.setQueryData(messagesQuery(id).queryKey, (old) =>
      old?.filter((x) => x.created_at < m.created_at),
    );
    run("send", built);
  }

  const list: Msg[] = [...(messages ?? []), ...(optimistic ? [optimistic] : [])];
  const lastAssistantIdx = (() => {
    for (let i = list.length - 1; i >= 0; i -= 1) if (list[i]?.role === "assistant") return i;
    return -1;
  })();

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-7" role="log" aria-label="Conversation">
          {error && <div role="alert" className="glass-card rounded-2xl p-5">
            <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> This chat couldn't be loaded</p>
            <p className="mt-1 text-sm text-muted-foreground">Your draft remains available below.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void reloadMessages()}>Try again</Button>
              <Button size="sm" variant="outline" asChild><Link to="/auth">Go to sign in</Link></Button>
              <Button size="sm" variant="outline" asChild><Link to="/chat">New chat</Link></Button>
            </div>
          </div>}
          {isLoading && (
            <div className="space-y-6" aria-busy="true" aria-label="Loading messages">
              <div className="flex justify-end">
                <Skeleton className="h-11 w-[46%] rounded-2xl rounded-br-md" />
              </div>
              <div className="flex gap-3">
                <Skeleton className="h-8 w-8 shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2.5 pt-0.5">
                  <Skeleton className="h-4 w-[82%]" />
                  <Skeleton className="h-4 w-[64%]" />
                  <Skeleton className="h-4 w-[40%]" />
                </div>
              </div>
              <div className="flex justify-end">
                <Skeleton className="h-10 w-[38%] rounded-2xl rounded-br-md opacity-70" />
              </div>
            </div>
          )}

          {!error && !isLoading && list.length === 0 && streamText === null && (
            <div className="animate-fade-up flex flex-col items-center justify-center py-16 text-center">
              <span className="relative">
                <span
                  className="absolute -inset-3 rounded-3xl bg-primary/20 blur-xl"
                  aria-hidden="true"
                />
                <DestroMark className="relative h-14 w-14 rounded-2xl" />
              </span>
              <h2 className="font-display mt-5 text-xl font-semibold text-foreground">
                Say hello to Destro
              </h2>
              <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
                This chat is a blank page. Ask anything below — or attach a text file to get
                started.
              </p>
            </div>
          )}

          {list.map((m, i) => {
            if (m.role === "user") {
              const parsed = parseMessageAttachments(m.content);
              return (
                <div key={m.id} className="group animate-message-in flex flex-col items-end">
                  {editing === m.id ? (
                    <div className="glass-card w-full max-w-[88%] space-y-3 rounded-2xl p-3.5">
                      {parsed.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {parsed.attachments.map((a, idx) => (
                            <span
                              key={`${a.name}-${idx}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary-glow"
                            >
                              <FileText className="h-3 w-3" /> {a.name}
                            </span>
                          ))}
                        </div>
                      )}
                      <Textarea
                        value={editVal}
                        onChange={(e) => setEditVal(e.target.value)}
                        autoFocus
                        aria-label="Edit message"
                        placeholder={
                          parsed.attachments.length
                            ? "Add a note about these files…"
                            : "Edit your message…"
                        }
                        className="min-h-[80px] bg-surface/70"
                      />
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => void saveEdit(m)}
                          disabled={!formatMessageWithAttachments(editVal, parsed.attachments)}
                        >
                          Save &amp; resend
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="max-w-[86%] rounded-2xl rounded-br-md border border-primary/25 bg-user-bubble px-4 py-2.5 text-[15px] leading-relaxed text-user-bubble-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_12px_30px_-18px_rgb(var(--primary-rgb)/0.55)]">
                        {parsed.attachments.length > 0 && (
                          <div className="mb-2 flex flex-wrap gap-1.5">
                            {parsed.attachments.map((a, idx) => (
                              <span
                                key={`${a.name}-${idx}`}
                                className="inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/15 px-2 py-1 text-[11px] font-semibold text-primary-glow"
                                title={a.name}
                              >
                                <FileText className="h-3 w-3 shrink-0" />
                                <span className="truncate">{a.name}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        {parsed.text && <div className="whitespace-pre-wrap">{parsed.text}</div>}
                      </div>
                      {!streaming && m.id !== "pending" && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditVal(parsed.text || (parsed.attachments.length ? "" : m.content));
                            setEditing(m.id);
                          }}
                          className="hover-reveal mt-1.5 flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label="Edit message"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            }
            return (
              <AssistantMsg
                key={m.id}
                content={m.content}
                canRegenerate={!streaming && i === lastAssistantIdx && streamText === null}
                onRegenerate={() => run("regenerate")}
                  onCanvas={() => {
                    updateWorkspace({ canvas: firstCodeBlock(m.content) ?? m.content });
                    setWorkspaceTab("canvas");
                  }}
                  onTasks={(items) => {
                    updateWorkspace((old) => ({ ...old, tasks: [...old.tasks, ...items.map((title) => ({
                      id: workspaceId(), title, done: false, due: "",
                    }))] }));
                    setWorkspaceTab("tasks");
                  }}
                  onAsk={(text, mode) => void run("send", text, model, mode)}
                  workspaceReady={workspaceReady}
                  streaming={streaming}
              />
            );
          })}

          {streamText !== null && (
            <div className="animate-message-in flex gap-3">
              <AssistantAvatar />
              <div className="min-w-0 flex-1">
                {streamText ? (
                  <div className="animate-fade-in rounded-2xl rounded-tl-md border border-border/70 bg-card/55 px-4 py-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.04)] backdrop-blur-[2px]">
                    <Markdown>{streamText}</Markdown>
                    <span className="stream-caret" aria-hidden="true" />
                  </div>
                ) : (
                  <div className="glass-card inline-flex rounded-2xl rounded-tl-md px-4 py-3.5">
                    <ThinkingOrb size={44} />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {!atBottom && (streaming || list.length > 0) && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="animate-pop-in absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-primary/35 bg-popover/90 px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-[0_12px_30px_-12px_rgb(0_0_0/0.9),0_0_22px_-10px_rgb(var(--primary-rgb)/0.8)] backdrop-blur-md transition-[transform,color,border-color,box-shadow] duration-200 hover:border-primary/70 hover:text-primary-glow active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          {streaming ? "New reply — jump to latest" : "Jump to latest"}
        </button>
      )}

      <div className="px-3">
        {workspaceTab && <ChatWorkspacePanel tab={workspaceTab} onTab={setWorkspaceTab}
          onClose={() => setWorkspaceTab(null)} workspace={workspace} update={updateWorkspace}
          sharedMemory={sharedMemory} ready={workspaceReady} streaming={streaming}
          onAsk={(text, mode) => void run("send", text, model, mode)}
          onVoiceAsk={(text) => run("send", text, model, "auto", true)} />}
        <div className="mx-auto flex max-w-3xl flex-wrap gap-2 py-1">
          <button type="button" onClick={() => setWorkspaceTab(workspaceTab ? null : "tasks")}
            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
            <PanelRightOpen className="h-3.5 w-3.5" /> Workspace tools
          </button>
        </div>
      </div>
      {failedDraft && <div role="alert" className="mx-auto mb-2 w-[calc(100%-1.5rem)] max-w-3xl rounded-xl border border-border bg-card p-3">
        <p className="text-sm font-semibold">Message could not be sent</p>
        <p className="text-xs text-muted-foreground">{failedDraft.message}</p>
        <p className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap text-sm">{failedDraft.text}</p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="outline" disabled={streaming} onClick={() => {
            const last = messages?.at(-1);
            const previous = messages?.at(-2);
            if (last?.role === "assistant" && previous?.role === "user" && previous.content === failedDraft.text) {
              setFailedDraft(null);
              try { sessionStorage.removeItem("destro-failed:" + id); } catch { /* storage unavailable */ }
              toast.info("The reply is already in this chat.");
            } else if (last?.role === "user" && last.content === failedDraft.text) {
              void run("regenerate", undefined, model, failedDraft.mode);
            } else {
              void run("send", failedDraft.text, model, failedDraft.mode);
            }
          }}>Retry</Button>
          <Button size="sm" variant="outline" asChild><Link to="/auth">Go to sign in</Link></Button>
          <Button size="sm" variant="ghost" onClick={() => {
            setFailedDraft(null);
            try { sessionStorage.removeItem("destro-failed:" + id); } catch { /* storage unavailable */ }
          }}>Dismiss</Button>
        </div>
      </div>}
      <Composer
        onSend={(t, toolMode) => void run("send", t, model, toolMode)}
        onStop={() => abortRef.current?.abort()}
        streaming={streaming}
        model={model}
        onModel={setModel}
        autoFocus
      />
    </div>
  );
}

function AssistantAvatar() {
  return (
    <span className="relative mt-0.5 block h-8 w-8 shrink-0" aria-hidden="true">
      <span className="absolute inset-0 rounded-xl bg-primary/25 blur-md" />
      <DestroMark className="relative h-8 w-8 rounded-xl" />
    </span>
  );
}

function AssistantMsg({
  content,
  canRegenerate,
  onRegenerate,
  onCanvas,
  onTasks,
  onAsk,
  workspaceReady,
  streaming,
}: {
  content: string;
  canRegenerate: boolean;
  onRegenerate: () => void;
  onCanvas: () => void;
  onTasks: (items: string[]) => void;
  onAsk: (text: string, mode: ChatToolMode) => void;
  workspaceReady: boolean;
  streaming: boolean;
}) {
  const [showSources, setShowSources] = useState(false);
  const sources = responseSources(content);
  const tasks = checklistItems(content);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  function copy() {
    const done = () => {
      setCopied(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    };
    if (!navigator.clipboard?.writeText) {
      toast.error("Clipboard access isn't available in this browser.");
      return;
    }
    navigator.clipboard
      .writeText(content)
      .then(done)
      .catch(() => toast.error("Couldn't copy the reply."));
  }

  const actionClass =
    "inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-1.5 text-[11px] font-medium text-muted-foreground transition-[color,background-color,transform] duration-200 hover:bg-accent hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="group animate-message-in flex gap-3">
      <AssistantAvatar />
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl rounded-tl-md border border-border/70 bg-card/55 px-4 py-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.04)] backdrop-blur-[2px]">
          <Markdown>{content}</Markdown>
        </div>
        {showSources && sources.length > 0 && <div className="mt-2 space-y-2 rounded-xl border border-border p-3 text-xs">
          <div className="flex items-center gap-1 font-semibold"><BookOpen className="h-4 w-4" /> Source Explorer</div>
          {sources.map((s) => <div key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer" className="text-primary underline">{s.title}</a>
            <span className="ml-2 text-muted-foreground">{new URL(s.url).hostname}</span>
          </div>)}
          <p className="text-muted-foreground">Publication dates and confidence are only available when the sources provide them.</p>
          <button type="button" disabled={streaming} className="rounded-lg border border-border px-2 py-1"
            onClick={() => onAsk("Compare these sources, including dates, disagreements and evidence gaps where available:\n" + sources.map((s) => s.title + " " + s.url).join("\n"), "web")}>Compare sources</button>
        </div>}
        <div className="mt-1.5 flex flex-wrap gap-1 pl-1 text-muted-foreground">
          <button type="button" className={actionClass} onClick={() => speakReply(content)}><Volume2 className="h-3.5 w-3.5" /> Read aloud</button>
          <button type="button" className={actionClass} disabled={!workspaceReady} onClick={onCanvas}><Pencil className="h-3.5 w-3.5" /> Canvas</button>
          {tasks.length > 0 && <button type="button" className={actionClass} disabled={!workspaceReady} onClick={() => onTasks(tasks)}><ListPlus className="h-3.5 w-3.5" /> Add tasks</button>}
          {sources.length > 0 && <button type="button" className={actionClass} onClick={() => setShowSources(!showSources)}>Sources ({sources.length})</button>}
          <button type="button" onClick={copy} className={actionClass} aria-label="Copy reply">
            {copied ? (
              <span className="animate-pop-in inline-flex items-center gap-1 text-primary-glow">
                <Check className="h-3.5 w-3.5" /> Copied
              </span>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy
              </>
            )}
          </button>
          {canRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              className={`${actionClass} group/regen`}
              aria-label="Regenerate reply"
            >
              <RefreshCw className="h-3.5 w-3.5 transition-transform duration-300 group-hover/regen:rotate-90" />{" "}
              Regenerate
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
