import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BookOpen, ClipboardList, Code2, Download, FileText, Mic, NotebookPen, Volume2, X,
} from "lucide-react";
import {
  emptyWorkspace, parseWorkspace, workspaceId, workspaceKey,
  type ChatWorkspace,
} from "@/lib/chat-workspace";
import { loadAssignments } from "@/lib/projects";
import type { ChatToolMode } from "@/lib/chat-tools";
import { useSpeechInput } from "@/hooks/use-speech";
import { useWisprDictation } from "@/hooks/use-wispr-dictation";

const CodingPreview = lazy(() =>
  import("@/components/coding-preview").then((m) => ({ default: m.CodingPreview })),
);

export type WorkspaceTab = "tasks" | "canvas" | "memory" | "study" | "voice";

export function useChatWorkspace(user: string | null, conversation: string) {
  const [workspace, setWorkspace] = useState<ChatWorkspace>(emptyWorkspace);
  const [loadedKey, setLoadedKey] = useState("");
  const key = user ? workspaceKey(user, conversation) : "";
  const project = user ? loadAssignments(user)[conversation] : undefined;
  const memoryKey = user && project ? workspaceKey(user, "project:" + project) + ":memory" : "";
  useEffect(() => {
    if (!key) return;
    try {
      const value = parseWorkspace(localStorage.getItem(key));
      if (memoryKey) value.memory = localStorage.getItem(memoryKey) ?? value.memory;
      setWorkspace(value);
    } catch { setWorkspace(emptyWorkspace()); }
    setLoadedKey(key);
  }, [key, memoryKey]);

  function update(change: Partial<ChatWorkspace> | ((old: ChatWorkspace) => ChatWorkspace)) {
    if (!key || loadedKey !== key) return;
    setWorkspace((old) => {
      const next = typeof change === "function" ? change(old) : { ...old, ...change };
      try {
        localStorage.setItem(key, JSON.stringify(next));
        if (memoryKey) localStorage.setItem(memoryKey, next.memory);
      } catch { toast.error("Workspace could not be saved on this device."); }
      return next;
    });
  }
  return { workspace, update, ready: !!key && loadedKey === key, sharedMemory: !!memoryKey };
}

export function speakReply(text: string): Promise<void> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    toast.error("Read aloud is unavailable in this browser.");
    return Promise.resolve();
  }
  window.speechSynthesis.cancel();
  const plain = text.replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g, " Code block. ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*#_]/g, "");
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(plain);
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

const tabs = [
  { id: "tasks", label: "Tasks", icon: ClipboardList },
  { id: "canvas", label: "Canvas", icon: Code2 },
  { id: "memory", label: "Memory", icon: NotebookPen },
  { id: "study", label: "Study", icon: BookOpen },
  { id: "voice", label: "Voice", icon: Mic },
] as const;

function VoiceConversation({ onAsk }: { onAsk: (text: string) => Promise<string> }) {
  const active = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState("Stopped");
  const askRef = useRef(onAsk);
  askRef.current = onAsk;
  const startRef = useRef<() => boolean>(() => false);
  const stopRef = useRef<() => void>(() => {});
  const handleReply = useRef<(text: string) => Promise<void>>(async () => {});
  const wispr = useWisprDictation({
    autoStopOnSilence: true,
    onText: (text) => { if (active.current && text.trim()) void handleReply.current(text.trim()); },
    onError: (message) => {
      active.current = false;
      setStatus("Stopped");
      toast.error(message);
    },
  });
  const speech = useSpeechInput({
    onTranscript: (text) => {
      if (!active.current || !text.trim()) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(async () => {
        if (!active.current) return;
        stopRef.current();
        setStatus("Thinking");
        const reply = await askRef.current(text.trim());
        if (!active.current) return;
        if (reply) {
          setStatus("Speaking");
          await speakReply(reply);
        }
        if (active.current) {
          if (startRef.current()) setStatus("Listening");
          else { active.current = false; setStatus("Stopped"); }
        }
      }, 1800);
    },
    onError: (message) => {
      active.current = false;
      window.clearTimeout(timer.current);
      setStatus("Stopped");
      toast.error(message);
    },
  });
  startRef.current = speech.start;
  stopRef.current = speech.stop;
  async function startListening() {
    const started = wispr.configured ? await wispr.start() : speech.start();
    if (started && active.current) setStatus("Listening");
    else if (!started) { active.current = false; setStatus("Stopped"); }
  }
  handleReply.current = async (text) => {
    setStatus("Thinking");
    const reply = await askRef.current(text);
    if (!active.current) return;
    if (reply) {
      setStatus("Speaking");
      await speakReply(reply);
    }
    if (active.current) await startListening();
  };
  useEffect(() => () => {
    active.current = false;
    window.clearTimeout(timer.current);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);
  function toggle() {
    if (active.current) {
      active.current = false;
      window.clearTimeout(timer.current);
      if (wispr.configured) wispr.cancel(); else speech.stop();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      setStatus("Stopped");
    } else {
      active.current = true;
      void startListening();
    }
  }
  return <div className="space-y-2 text-sm">
    <p>Speak a question and pause. Destro sends it, reads the reply, then listens again.</p>
    <button type="button" disabled={!wispr.configured && !speech.supported} onClick={toggle}
      className="rounded-lg bg-primary px-3 py-2 text-primary-foreground disabled:opacity-40">
      {status === "Stopped" ? "Start voice conversation" : "Stop voice conversation"}
    </button>
    <p className="text-xs text-muted-foreground">{wispr.configured ? "Wispr Flow · " + status : speech.supported ? "Browser speech · " + status : "Speech recognition is unavailable in this browser."}</p>
  </div>;
}

export function ChatWorkspacePanel(props: {
  tab: WorkspaceTab;
  onTab: (tab: WorkspaceTab) => void;
  onClose: () => void;
  workspace: ChatWorkspace;
  update: (change: Partial<ChatWorkspace> | ((old: ChatWorkspace) => ChatWorkspace)) => void;
  sharedMemory: boolean;
  ready: boolean;
  onAsk: (text: string, mode: ChatToolMode) => void;
  onVoiceAsk: (text: string) => Promise<string>;
  streaming: boolean;
}) {
  const { workspace: w, update } = props;
  const [task, setTask] = useState("");
  const [due, setDue] = useState("");
  const [preview, setPreview] = useState(false);
  const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
  function addTask() {
    if (!task.trim()) return;
    update((old) => ({ ...old, tasks: [...old.tasks, {
      id: workspaceId(), title: task.trim().slice(0, 240), due, done: false,
    }] }));
    setTask("");
    setDue("");
  }
  function download() {
    const url = URL.createObjectURL(new Blob([w.canvas], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = preview ? "destro-canvas.html" : "destro-canvas.txt";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section aria-label="Chat workspace" className="mx-auto max-h-[50vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-lg">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold"><FileText className="h-4 w-4" /> Chat workspace</h2>
        <button type="button" onClick={props.onClose} aria-label="Close workspace"><X className="h-4 w-4" /></button>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-pressed={props.tab === id} onClick={() => props.onTab(id)}
            className={"inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs " +
              (props.tab === id ? "border-primary bg-primary/15 text-primary" : "border-border")}>
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>
      {!props.ready ? <p className="text-sm text-muted-foreground">Loading workspace…</p> : <>
        {props.tab === "tasks" && <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input className={field + " min-w-32 flex-1"} value={task} onChange={(e) => setTask(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") addTask(); }} placeholder="New task" aria-label="New task" />
            <input type="date" className={field + " w-auto"} value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
            <button type="button" className="rounded-lg bg-primary px-3 text-sm text-primary-foreground" onClick={addTask}>Add</button>
          </div>
          <p className="text-xs text-muted-foreground">{w.tasks.filter((t) => t.done).length} of {w.tasks.length} completed. Due dates appear here.</p>
          {w.tasks.map((t) => <div key={t.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={t.done} aria-label={"Complete " + t.title}
              onChange={(e) => update((old) => ({ ...old, tasks: old.tasks.map((x) => x.id === t.id ? { ...x, done: e.target.checked } : x) }))} />
            <span className={"flex-1 " + (t.done ? "line-through text-muted-foreground" : "")}>{t.title}</span>
            <span className="text-xs text-muted-foreground">{t.due}</span>
            <button type="button" aria-label={"Remove " + t.title} onClick={() => update((old) => ({ ...old, tasks: old.tasks.filter((x) => x.id !== t.id) }))}><X className="h-3.5 w-3.5" /></button>
          </div>)}
        </div>}
        {props.tab === "canvas" && <div className="space-y-2">
          <div className="flex flex-wrap gap-3 text-xs">
            <button type="button" onClick={() => setPreview(!preview)}>{preview ? "Edit canvas" : "Preview HTML"}</button>
            <button type="button" onClick={download} className="inline-flex items-center gap-1"><Download className="h-3.5 w-3.5" /> Download</button>
          </div>
          {preview ? <Suspense fallback={<p>Loading preview…</p>}><CodingPreview files={[{ path: "index.html", content: w.canvas }]} /></Suspense> :
            <textarea className={field + " min-h-48 font-mono"} value={w.canvas} onChange={(e) => update({ canvas: e.target.value })} placeholder="Open a reply in Canvas or write here…" aria-label="Canvas editor" />}
        </div>}
        {props.tab === "memory" && <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{props.sharedMemory ? "Shared across this project's chats on this device." : "Saved for this chat on this device."} Included in future replies.</p>
          <textarea className={field + " min-h-28"} maxLength={3000} value={w.memory} onChange={(e) => update({ memory: e.target.value })}
            placeholder="Goals, decisions and file notes to remember…" aria-label="Project memory" />
        </div>}
        {props.tab === "study" && <div className="space-y-2">
          <input className={field} value={w.studyTopic} onChange={(e) => update({ studyTopic: e.target.value })} placeholder="Topic to study" aria-label="Study topic" />
          <div className="flex flex-wrap gap-2">
            {["Explain a lesson", "Quiz me", "Make flashcards", "Exam practice"].map((action) =>
              <button key={action} type="button" disabled={!w.studyTopic.trim() || props.streaming}
                className="rounded-lg border border-border px-2 py-1 text-xs disabled:opacity-40"
                onClick={() => props.onAsk(action + " about " + w.studyTopic, "school")}>{action}</button>)}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={w.studyDone} onChange={(e) => update({ studyDone: e.target.checked })} /> Topic completed</label>
        </div>}
        {props.tab === "voice" && <VoiceConversation onAsk={props.onVoiceAsk} />}
        <label className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <input type="checkbox" checked={w.readReplies} onChange={(e) => update({ readReplies: e.target.checked })} />
          <Volume2 className="h-3.5 w-3.5" /> Read new replies aloud
        </label>
      </>}
    </section>
  );
}
