import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";
import { MODEL_TIERS, MAX_MESSAGE_CHARS, type ModelTier } from "@/lib/models";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function Composer(props: {
  onSend: (text: string) => void;
  onStop: () => void;
  streaming: boolean;
  model: ModelTier;
  onModel: (m: ModelTier) => void;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!props.streaming) ref.current?.focus();
  }, [props.streaming]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 240) + "px";
  }, [text]);

  function send() {
    const t = text.trim();
    if (!t || props.streaming || t.length > MAX_MESSAGE_CHARS) return;
    props.onSend(t);
    setText("");
  }

  const over = text.length > MAX_MESSAGE_CHARS;

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-4">
      <div className="rounded-2xl border border-border bg-card p-2 shadow-ember focus-within:ring-2 focus-within:ring-ring">
        <label htmlFor="composer" className="sr-only">Message Destro AI</label>
        <textarea
          id="composer"
          ref={ref}
          autoFocus={props.autoFocus}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Ask Destro anything…"
          className="block w-full resize-none bg-transparent px-2 py-2 text-[15px] text-card-foreground outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center justify-between gap-2 pt-1">
          <Select value={props.model} onValueChange={(v) => props.onModel(v as ModelTier)}>
            <SelectTrigger className="h-8 w-auto gap-1 border-none bg-muted text-xs" aria-label="Model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(MODEL_TIERS) as ModelTier[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {MODEL_TIERS[k].label} <span className="text-muted-foreground">· {MODEL_TIERS[k].hint}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            {over && <span className="text-xs text-destructive">Too long ({text.length}/{MAX_MESSAGE_CHARS})</span>}
            {props.streaming ? (
              <button type="button" onClick={props.onStop} aria-label="Stop generating" className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-background">
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button type="button" onClick={send} disabled={!text.trim() || over} aria-label="Send message" className="flex h-9 w-9 items-center justify-center rounded-full bg-ember text-primary-foreground disabled:opacity-40">
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted-foreground">Destro AI can make mistakes. Check important info. · Powered by Nexora Techs Dev</p>
    </div>
  );
}
