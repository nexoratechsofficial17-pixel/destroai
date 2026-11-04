import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Pencil, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { messagesQuery, conversationsQuery } from "@/lib/queries";
import { streamReply } from "@/lib/chat-api";
import { isModelTier, type ModelTier } from "@/lib/models";
import { Composer } from "@/components/composer";
import { Markdown } from "@/components/markdown";
import { DestroMark } from "@/components/destro-logo";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useModelChoice } from "@/lib/use-default-model";

export const Route = createFileRoute("/_authenticated/chat/$id")({
  component: ChatPage,
});

function ChatPage() {
  const { id } = Route.useParams();
  return <ChatView key={id} id={id} />;
}

type Msg = { id: string; role: string; content: string };

function ChatView({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data: messages, isLoading, error } = useQuery(messagesQuery(id));
  const { data: convos } = useQuery(conversationsQuery);
  const convo = convos?.find((c) => c.id === id);
  const [model, setModel] = useModelChoice(convo?.model);
  const [optimistic, setOptimistic] = useState<Msg | null>(null);
  const [streamText, setStreamText] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const startedPending = useRef(false);

  const run = useCallback(
    async (mode: "send" | "regenerate", content?: string, tier: ModelTier = model) => {
      const ac = new AbortController();
      abortRef.current = ac;
      setStreaming(true);
      setStreamText("");
      if (mode === "send" && content) setOptimistic({ id: "pending", role: "user", content });
      if (mode === "regenerate") {
        qc.setQueryData(messagesQuery(id).queryKey, (old) => {
          if (!old?.length || old[old.length - 1]?.role !== "assistant") return old;
          return old.slice(0, -1);
        });
      }
      try {
        await streamReply({
          conversationId: id,
          ...(content !== undefined ? { content } : {}),
          mode,
          model: tier,
          signal: ac.signal,
          onText: (t) => setStreamText((s) => (s ?? "") + t),
        });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Something went wrong.");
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
    },
    [id, model, qc],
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
        const p = JSON.parse(raw) as { text: string; model: string };
        runRef.current("send", p.text, isModelTier(p.model) ? p.model : "balanced");
      } catch {
        /* ignore malformed pending entry */
      }
    }, 50);
    return () => clearTimeout(t);
  }, [id]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages?.length, streamText, optimistic]);

  async function saveEdit(msg: Msg) {
    const text = editVal.trim();
    if (!text) return;
    setEditing(null);
    const { data: m } = await supabase.from("messages").select("created_at").eq("id", msg.id).single();
    if (!m) { toast.error("Couldn't edit that message."); return; }
    const { error: delErr } = await supabase
      .from("messages")
      .delete()
      .eq("conversation_id", id)
      .gte("created_at", m.created_at);
    if (delErr) { toast.error("Couldn't edit that message."); return; }
    qc.setQueryData(messagesQuery(id).queryKey, (old) => old?.filter((x) => x.created_at < m.created_at));
    run("send", text);
  }

  if (error)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-muted-foreground">This chat couldn't be loaded.</p>
        <Button asChild variant="outline"><Link to="/chat">Start a new chat</Link></Button>
      </div>
    );

  const list: Msg[] = [...(messages ?? []), ...(optimistic ? [optimistic] : [])];
  const lastAssistantIdx = (() => {
    for (let i = list.length - 1; i >= 0; i--) if (list[i]?.role === "assistant") return i;
    return -1;
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
          {isLoading && (
            <div className="space-y-4">
              <Skeleton className="ml-auto h-10 w-1/2" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}
          {!isLoading && list.length === 0 && streamText === null && (
            <p className="text-center text-muted-foreground">No messages yet. Say hello below.</p>
          )}
          {list.map((m, i) =>
            m.role === "user" ? (
              <div key={m.id} className="group flex flex-col items-end">
                {editing === m.id ? (
                  <div className="w-full max-w-[85%] space-y-2">
                    <Textarea value={editVal} onChange={(e) => setEditVal(e.target.value)} autoFocus aria-label="Edit message" />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      <Button size="sm" onClick={() => saveEdit(m)}>Save & resend</Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-user-bubble px-4 py-2.5 text-[15px] text-user-bubble-foreground">
                      {m.content}
                    </div>
                    {!streaming && m.id !== "pending" && (
                      <button onClick={() => { setEditVal(m.content); setEditing(m.id); }} className="mt-1 flex items-center gap-1 text-xs text-muted-foreground opacity-0 hover:text-foreground focus:opacity-100 group-hover:opacity-100" aria-label="Edit message">
                        <Pencil className="h-3 w-3" />Edit
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <AssistantMsg key={m.id} content={m.content} canRegenerate={!streaming && i === lastAssistantIdx && streamText === null} onRegenerate={() => run("regenerate")} />
            ),
          )}
          {streamText !== null && (
            <div className="flex gap-3">
              <DestroMark className="mt-0.5 h-7 w-7 shrink-0" />
              <div className="min-w-0 flex-1">
                {streamText ? (
                  <Markdown>{streamText}</Markdown>
                ) : (
                  <div className="flex gap-1 py-3" aria-label="Destro is thinking">
                    {[0, 1, 2].map((d) => (
                      <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-primary" style={{ animationDelay: `${d * 150}ms` }} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>
      <Composer onSend={(t) => run("send", t)} onStop={() => abortRef.current?.abort()} streaming={streaming} model={model} onModel={setModel} autoFocus />
    </div>
  );
}

function AssistantMsg({ content, canRegenerate, onRegenerate }: { content: string; canRegenerate: boolean; onRegenerate: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="group flex gap-3">
      <DestroMark className="mt-0.5 h-7 w-7 shrink-0" />
      <div className="min-w-0 flex-1">
        <Markdown>{content}</Markdown>
        <div className="mt-2 flex gap-1 text-muted-foreground opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
          <button
            onClick={() => navigator.clipboard.writeText(content).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
            className="rounded p-1.5 hover:bg-muted hover:text-foreground"
            aria-label="Copy reply"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          {canRegenerate && (
            <button onClick={onRegenerate} className="rounded p-1.5 hover:bg-muted hover:text-foreground" aria-label="Regenerate reply">
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
