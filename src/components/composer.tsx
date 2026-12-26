import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ArrowUp, ClipboardPaste, FileText, Mic, Paperclip, Square, X } from "lucide-react";
import { toast } from "sonner";
import { MAX_MESSAGE_CHARS, MODEL_TIERS, type ModelTier } from "@/lib/models";
import { isChatToolMode, selectChatTool, type ChatToolMode } from "@/lib/chat-tools";
import {
  formatBytes,
  formatMessageWithAttachments,
  isSupportedTextFile,
  textLengthExcludingImages,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
} from "@/lib/attachments";
import {
  classifyDocument,
  extractDocumentText,
  prepareImageDataUrl,
  MAX_DOCUMENT_BYTES,
  MAX_EXTRACTED_CHARS,
} from "@/lib/file-intelligence";
import { supabase } from "@/integrations/supabase/client";
import { useSpeechInput } from "@/hooks/use-speech";
import { useWisprDictation } from "@/hooks/use-wispr-dictation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Draft = {
  id: string;
  name: string;
  size: number;
  content: string;
  /** Compressed data URL for image drafts (content stays empty for images). */
  imageDataUrl?: string;
  progress: number;
  status: "reading" | "ready";
};

function makeId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Best-effort upload of the original file to the private `chat-attachments`
 * Supabase Storage bucket under the signed-in user's folder. Failures are
 * ignored on purpose: the extracted content already travels with the message,
 * and the bucket may not exist in every environment yet.
 */
async function uploadOriginalToStorage(file: File, draftId: string): Promise<void> {
  try {
    const { data } = await supabase.auth.getUser();
    const userId = data.user?.id;
    if (!userId) return;
    const safeName = file.name.replace(/[^\w.-]+/g, "_").slice(0, 80) || "file";
    await supabase.storage
      .from("chat-attachments")
      .upload(`${userId}/${draftId}-${safeName}`, file, { upsert: false });
  } catch {
    /* storage optional — see comment above */
  }
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function Composer(props: {
  onSend: (text: string, toolMode: ChatToolMode) => void;
  onStop: () => void;
  streaming: boolean;
  model: ModelTier;
  onModel: (m: ModelTier) => void;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const [toolMode, setToolMode] = useState<ChatToolMode>(() => {
    try {
      const saved = localStorage.getItem("destro-chat-tool");
      return isChatToolMode(saved) ? saved : "auto";
    } catch {
      return "auto";
    }
  });
  function changeToolMode(mode: ChatToolMode) {
    setToolMode(mode);
    selectChatTool(mode);
  }
  useEffect(() => {
    const onChange = (event: Event) => {
      const mode = (event as CustomEvent<unknown>).detail;
      if (isChatToolMode(mode)) setToolMode(mode);
    };
    window.addEventListener("destro-chat-tool-change", onChange);
    return () => window.removeEventListener("destro-chat-tool-change", onChange);
  }, []);
  const [attachments, setAttachments] = useState<Draft[]>([]);
  const attachmentsRef = useRef<Draft[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  const ready = attachments.filter((a) => a.status === "ready");
  const reading = attachments.some((a) => a.status === "reading");
  const built = formatMessageWithAttachments(text, ready);
  const over = textLengthExcludingImages(built) > MAX_MESSAGE_CHARS;
  const canSend = !props.streaming && !reading && !over && built.length > 0;

  const voiceBaseRef = useRef("");
  const speech = useSpeechInput({
    onTranscript: (transcript) => setText(voiceBaseRef.current + transcript),
    onError: (message) => toast.error(message),
  });
  const wispr = useWisprDictation({
    onText: (transcript) => setText(voiceBaseRef.current + transcript),
    onError: (message) => toast.error(message),
  });
  const listening = speech.listening || wispr.recording;
  const stopVoice = () => { if (wispr.recording) wispr.stop(); else speech.stop(); };

  useEffect(() => {
    if (!props.streaming) ref.current?.focus();
  }, [props.streaming]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  useEffect(() => {
    if (!listening) {
      setElapsed(0);
      return;
    }
    setElapsed(0);
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [listening]);

  // Keep voice text anchored to whatever the user had typed before recording.
  useEffect(() => {
    if (!listening) return;
    const base = voiceBaseRef.current;
    if (!base) return;
    setText((current) => (current.startsWith(base) ? current : base + current));
  }, [listening]);

  function send() {
    if (!canSend) return;
    if (listening) { stopVoice(); return; }
    if (wispr.transcribing) return;
    props.onSend(built, toolMode);
    setText("");
    setAttachments([]);
  }

  function removeAttachment(id: string) {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }

  async function addFiles(list: File[]) {
    let slots = MAX_ATTACHMENTS - attachmentsRef.current.length;
    if (slots <= 0) {
      toast.error(`You can attach up to ${MAX_ATTACHMENTS} files.`);
      return;
    }
    const accepted: File[] = [];
    for (const file of list) {
      if (slots <= 0) {
        toast.error(`You can attach up to ${MAX_ATTACHMENTS} files.`);
        break;
      }
      const kind = classifyDocument(file);
      const supported = kind !== null && (kind !== "text" || isSupportedTextFile(file));
      if (!supported) {
        toast.error(
          `${file.name} isn't supported. Attach PDF, DOCX, PPTX, XLSX, images, .txt, .md, .csv, .json or code files.`,
        );
        continue;
      }
      const limit = kind === "text" ? MAX_ATTACHMENT_BYTES : MAX_DOCUMENT_BYTES;
      if (file.size > limit) {
        toast.error(`${file.name} is too large — the limit is ${formatBytes(limit)} per file.`);
        continue;
      }
      accepted.push(file);
      slots -= 1;
    }
    if (!accepted.length) return;

    for (const file of accepted) {
      const id = makeId();
      const draft: Draft = {
        id,
        name: file.name,
        size: file.size,
        content: "",
        progress: 0,
        status: "reading",
      };
      attachmentsRef.current = [...attachmentsRef.current, draft];
      setAttachments((prev) => [...prev, draft]);
      const setProgress = (pct: number) =>
        setAttachments((prev) =>
          prev.map((a) => (a.id === id ? { ...a, progress: Math.max(4, Math.min(95, pct)) } : a)),
        );
      try {
        const kind = classifyDocument(file);
        if (kind === "image") {
          setProgress(50);
          const imageDataUrl = await prepareImageDataUrl(file);
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === id ? { ...a, imageDataUrl, progress: 100, status: "ready" } : a,
            ),
          );
        } else {
          const { text: content } = await extractDocumentText(file, setProgress);
          if (!content.trim()) {
            throw new Error(
              `${file.name} has no readable text (it may be scanned images or empty).`,
            );
          }
          if (content.length > MAX_EXTRACTED_CHARS) {
            throw new Error(
              `${file.name} is too large after reading — the limit is ${formatBytes(MAX_EXTRACTED_CHARS)}.`,
            );
          }
          setAttachments((prev) =>
            prev.map((a) => (a.id === id ? { ...a, content, progress: 100, status: "ready" } : a)),
          );
        }
        // Best-effort secure copy of the original into Supabase Storage
        // (private bucket, per-user folder). Never blocks sending: the
        // extracted text/image already travels with the message itself.
        void uploadOriginalToStorage(file, id);
      } catch (err) {
        setAttachments((prev) => prev.filter((a) => a.id !== id));
        toast.error(err instanceof Error ? err.message : `Couldn't read ${file.name}.`);
      }
    }
  }

  function onFilePick(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length) void addFiles(files);
  }

  async function pasteFromClipboard() {
    try {
      if (!navigator.clipboard?.readText)
        throw new Error("Clipboard access isn't available in this browser.");
      const content = await navigator.clipboard.readText();
      if (!content.trim()) {
        toast.error("Your clipboard is empty.");
        return;
      }
      if (attachmentsRef.current.length >= MAX_ATTACHMENTS) {
        toast.error(`You can attach up to ${MAX_ATTACHMENTS} files.`);
        return;
      }
      const size = new Blob([content]).size;
      if (size > MAX_ATTACHMENT_BYTES) {
        toast.error(
          `Clipboard text is too large to attach — the limit is ${formatBytes(MAX_ATTACHMENT_BYTES)}.`,
        );
        return;
      }
      const draft: Draft = {
        id: makeId(),
        name: "clipboard.txt",
        size,
        content,
        progress: 100,
        status: "ready",
      };
      attachmentsRef.current = [...attachmentsRef.current, draft];
      setAttachments((prev) => [...prev, draft]);
      ref.current?.focus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't read your clipboard.");
    }
  }

  function toggleVoice() {
    if (listening) {
      stopVoice();
      return;
    }
    if (props.streaming) return;
    const base = text.length && !/\s$/.test(text) ? `${text} ` : text;
    voiceBaseRef.current = base;
    const started = wispr.configured ? (void wispr.start(), true) : speech.start();
    if (started) {
      setText(base);
      ref.current?.focus();
    }
  }

  const used = textLengthExcludingImages(built);
  const remaining = MAX_MESSAGE_CHARS - used;

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-4 sm:px-4">
      <div className="composer-shell relative rounded-[1.4rem] p-2 backdrop-blur-md">
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".pdf,.docx,.pptx,.xlsx,.xls,image/png,image/jpeg,image/webp,image/gif,.txt,.md,.markdown,.mdx,.csv,.tsv,.json,.jsonl,.yaml,.yml,.toml,.xml,.html,.css,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.go,.rs,.rb,.php,.sh,.sql,text/*,application/json"
          className="hidden"
          onChange={onFilePick}
          tabIndex={-1}
          aria-hidden="true"
        />

        {listening && (
          <div className="animate-fade-in mx-1 mb-2 flex items-center gap-2.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-glow opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
            </span>
            <span className="flex h-4 items-end gap-[3px]" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className="voice-bar w-[3px] rounded-full bg-primary-glow"
                  style={{ animationDelay: `${i * 0.12}s` }}
                />
              ))}
            </span>
            <span className="text-xs font-semibold text-foreground">Listening…</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {formatClock(elapsed)}
            </span>
            <button
              type="button"
                onClick={stopVoice}
              className="ml-auto rounded-lg border border-border bg-card/70 px-2.5 py-1 text-xs font-semibold text-foreground transition hover:border-primary/50 hover:text-primary-glow"
            >
              Done
            </button>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1.5 pb-2 pt-0.5">
            {attachments.map((a) => (
              <div
                key={a.id}
                className="animate-pop-in relative flex min-w-0 max-w-[230px] items-center gap-2 overflow-hidden rounded-xl border border-border bg-surface/80 py-1.5 pl-2.5 pr-1.5 text-xs"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-primary-glow" aria-hidden="true" />
                <span className="truncate font-medium text-foreground">{a.name}</span>
                <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                  {a.status === "reading" ? `${a.progress}%` : formatBytes(a.size)}
                </span>
                {a.status === "reading" ? (
                  <span
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-primary/15"
                    aria-hidden="true"
                  >
                    <span
                      className="block h-full bg-linear-to-r from-primary to-primary-glow transition-[width] duration-200 ease-out"
                      style={{ width: `${a.progress}%` }}
                    />
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => removeAttachment(a.id)}
                    aria-label={`Remove ${a.name}`}
                    className="rounded-md p-0.5 text-muted-foreground transition hover:bg-accent hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <label htmlFor="composer" className="sr-only">
          Message Destro AI
        </label>
        <textarea
          id="composer"
          ref={ref}
          autoFocus={props.autoFocus}
          rows={1}
          value={text}
          onChange={(e) => {
            const next = e.target.value;
            if (speech.listening) voiceBaseRef.current = next;
            setText(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={
            wispr.transcribing ? "Transcribing with Wispr Flow…" : listening ? "Speak now…" : "Ask Destro anything…"
          }
          aria-label="Message Destro AI"
          className="block max-h-[240px] w-full resize-none bg-transparent px-2.5 py-2 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/75"
        />

        <div className="flex items-center justify-between gap-2 px-0.5 pt-1">
          <div className="flex min-w-0 items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Add attachment"
                  className="group flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-[color,background-color,transform] duration-200 hover:scale-105 hover:bg-accent hover:text-primary-glow active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Paperclip className="h-[18px] w-[18px] transition-transform duration-200 group-hover:-rotate-12" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top" className="w-64">
                <DropdownMenuLabel className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Add context
                </DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
                  <FileText className="text-primary-glow" />
                  <span>Upload document, image or text file</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void pasteFromClipboard()}>
                  <ClipboardPaste className="text-primary-glow" />
                  <span>Paste text from clipboard</span>
                </DropdownMenuItem>
                <p className="px-2.5 pb-1.5 pt-1 text-[11px] leading-snug text-muted-foreground">
                  Up to {MAX_ATTACHMENTS} files · documents/images up to{" "}
                  {formatBytes(MAX_DOCUMENT_BYTES)}, text files up to{" "}
                  {formatBytes(MAX_ATTACHMENT_BYTES)} each. Contents are sent with your message —
                  ask questions, summaries, notes or comparisons across documents.
                </p>
              </DropdownMenuContent>
            </DropdownMenu>

            <Select value={toolMode} onValueChange={(v) => {
              if (isChatToolMode(v)) changeToolMode(v);
            }} disabled={props.streaming}>
              <SelectTrigger className="h-8 w-auto gap-1.5 rounded-full px-3 text-xs" aria-label="Chat tools">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto tools</SelectItem>
                <SelectItem value="web">Live web</SelectItem>
                  <SelectItem value="school">Study tutor</SelectItem>
                  <SelectItem value="documents">Document Studio</SelectItem>
                  <SelectItem value="workflow">Smart workflow</SelectItem>
              </SelectContent>
            </Select>
            <Select value={props.model} onValueChange={(v) => props.onModel(v as ModelTier)}>
              <SelectTrigger
                className="h-8 w-auto gap-1.5 rounded-full border-border/80 bg-surface/70 px-3 text-xs font-semibold text-foreground/90 hover:border-primary/50"
                aria-label="Model"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(MODEL_TIERS) as ModelTier[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {MODEL_TIERS[k].label}{" "}
                    <span className="text-muted-foreground">· {MODEL_TIERS[k].hint}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5">
            {used > MAX_MESSAGE_CHARS * 0.75 && !over && (
              <span className="hidden text-[11px] tabular-nums text-muted-foreground sm:inline">
                {remaining.toLocaleString()} left
              </span>
            )}
            {over && (
              <span className="text-[11px] font-medium text-destructive">
                Too long ({used.toLocaleString()}/{MAX_MESSAGE_CHARS.toLocaleString()})
              </span>
            )}

            <button
              type="button"
              onClick={toggleVoice}
                disabled={(!wispr.configured && !speech.supported) || props.streaming || wispr.transcribing}
                aria-label={listening ? "Stop voice input" : "Start voice input"}
                aria-pressed={listening}
              title={
                  wispr.configured ? "Wispr Flow dictation" : !speech.supported
                  ? "Voice input isn't supported in this browser (try Chrome, Edge or Safari)"
                  : speech.listening
                    ? "Stop voice input"
                    : "Speak your message"
              }
              className={`group flex h-9 w-9 items-center justify-center rounded-full transition-[color,background-color,transform,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35 ${
                  listening
                  ? "bg-primary/20 text-primary-glow shadow-[0_0_0_1px_rgb(var(--primary-rgb)/0.45),0_0_20px_-4px_rgb(var(--primary-rgb)/0.7)]"
                  : "text-muted-foreground hover:scale-105 hover:bg-accent hover:text-foreground active:scale-95"
              }`}
            >
              <Mic
                className={`h-[18px] w-[18px] transition-transform duration-200 ${speech.listening ? "scale-110" : "group-hover:scale-110"}`}
              />
            </button>

            {props.streaming ? (
              <button
                type="button"
                onClick={props.onStop}
                aria-label="Stop generating"
                title="Stop generating"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-foreground transition-[border-color,background-color,box-shadow,transform] duration-200 hover:border-primary/60 hover:bg-accent hover:shadow-[0_0_22px_-6px_rgb(var(--primary-rgb)/0.65)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={send}
                disabled={!canSend}
                aria-label="Send message"
                title="Send message (Enter)"
                className="btn-gradient group flex h-10 w-10 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-40"
              >
                <ArrowUp className="h-[18px] w-[18px] transition-transform duration-200 group-hover:-translate-y-0.5 group-active:translate-y-0" />
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted-foreground">
        Destro AI can make mistakes. Check important info. · Enter to send, Shift+Enter for a new
        line · Powered by Nexora Techs Dev
      </p>
    </div>
  );
}
