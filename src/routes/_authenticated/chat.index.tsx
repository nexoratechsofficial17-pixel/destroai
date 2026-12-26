import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState, useEffect } from "react";
import { toast } from "sonner";
import { ArrowUpRight, Brain, Dices, Laugh, Mountain, Sparkles, Wand2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Composer } from "@/components/composer";
import { DestroMark } from "@/components/destro-logo";
import { DestroPortal } from "@/components/destro-portal";
import { NeuralSpinner } from "@/components/thinking-orb";
import { WorkspacePulse } from "@/components/workspace-pulse";
import { profileQuery } from "@/lib/queries";
import { useModelChoice } from "@/lib/use-default-model";
import type { ChatToolMode } from "@/lib/chat-tools";

const FUN = [
  {
    label: "Quick prompt 1",
    icon: Brain,
    prompts: ["Tell me a joke", "What's on your mind?"],
  },
  {
    label: "Quick prompt 2",
    icon: Sparkles,
    prompts: ["How are you?", "Tell me a fun fact"],
  },
  {
    label: "Quick prompt 3",
    icon: Wand2,
    prompts: ["Write a haiku", "Give me a quote"],
  },
];

const SUGGESTIONS = [
  "What are your default model speeds?",
  "How does custom instructions work?",
  "Can I save chat history?",
  "What's the difference between Fast and Deep?",
];

function NewChat() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: profile } = useQuery(profileQuery);
  const [model, setModel] = useModelChoice();
  const [starting, setStarting] = useState<string | null>(null);
  const [portal, setPortal] = useState(false);
  const [heroPhase, setHeroPhase] = useState<"pending" | "run">("run");

  // Play the Destro Portal intro when entering the chat page (every visit)
  useEffect(() => {
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    setHeroPhase("pending");
    setPortal(true);
  }, []);

  const handlePortalDone = useCallback(() => {
    setPortal(false);
    setHeroPhase("run");
  }, []);

  async function start(text: string, toolMode: ChatToolMode = "auto") {
    if (starting) return;
    setStarting(text);
    try {
      // Read the local session first (instant); RLS + /api/chat still validate the token.
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        navigate({ to: "/auth" });
        return;
      }
      const { data, error } = await supabase
        .from("conversations")
        .insert({ user_id: user.id, model })
        .select("id")
        .single();
      if (error || !data) {
        toast.error(
          error?.message
            ? `Couldn't start a new chat: ${error.message}`
            : "Couldn't start a new chat. Please try again.",
        );
        return;
      }
      try {
        sessionStorage.setItem(`destro-pending:${data.id}`, JSON.stringify({ text, model, toolMode }));
      } catch {
        /* storage unavailable — still open the chat */
      }
      qc.invalidateQueries({ queryKey: ["conversations"] });
      await navigate({ to: "/chat/$id", params: { id: data.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't start a new chat. Please try again.");
    } finally {
      setStarting(null);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {portal && <DestroPortal onDone={handlePortalDone} />}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pb-8 pt-8 sm:pt-12">
          <div className="animate-fade-up relative">
            <span
              className="absolute -inset-3 rounded-[1.6rem] bg-primary/25 blur-xl"
              aria-hidden="true"
            />
            <DestroMark className="relative h-14 w-14 rounded-2xl shadow-[0_0_28px_-4px_rgb(var(--primary-rgb)/0.6)]" />
          </div>
          <p className="animate-fade-up delay-1 mt-5 text-[11px] font-semibold uppercase tracking-[0.24em] text-primary-glow">
            Destro AI
          </p>
          <h1 className="animate-fade-up delay-2 font-display mt-2 text-center text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {profile?.display_name
              ? `Hey ${profile.display_name}, what's on your mind?`
              : "What's on your mind?"}
          </h1>
          <p className="animate-fade-up delay-3 mt-2 max-w-md text-center text-sm leading-relaxed text-muted-foreground">
            Ask anything, attach text or code files, or speak your question — Destro streams the
            answer right back.
          </p>

          <div className="mt-7 w-full">
            <WorkspacePulse />
          </div>

          <div
            className="animate-fade-up delay-4 mt-6 flex max-w-2xl flex-wrap justify-center gap-2"
            aria-label="Quick prompts"
          >
            {FUN.map((f) => {
              const pressed = starting !== null && starting === f.prompts[0];
              return (
                <button
                  key={f.label}
                  type="button"
                  disabled={starting !== null}
                  onClick={() =>
                    void start(
                      f.prompts[Math.floor(Math.random() * f.prompts.length)] ?? f.prompts[0]!,
                    )
                  }
                  className="group inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-accent/70 px-3.5 py-2 text-[13px] font-medium text-accent-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.04)] transition-[color,background-color,border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/55 hover:bg-accent hover:text-foreground hover:shadow-[0_8px_22px_-12px_rgb(var(--primary-rgb)/0.8)] active:scale-95 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {pressed && starting ? (
                    <NeuralSpinner size={14} />
                  ) : (
                    <f.icon className="h-4 w-4 text-primary-glow transition-transform duration-200 group-hover:scale-110" />
                  )}
                  {f.label}
                </button>
              );
            })}
          </div>

          <Composer
              onSend={async (text, toolMode) => {
              if (!text.trim()) return;
                await start(text, toolMode);
            }}
            onStop={() => {}}
            streaming={!!starting}
            model={model}
            onModel={setModel}
            autoFocus
          />
          <div className="mt-3.5 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
            {SUGGESTIONS.map((s, i) => (
              <button
                key={s}
                type="button"
                disabled={starting !== null}
                onClick={() => void start(s)}
                style={{ animationDelay: `${280 + i * 65}ms` }}
                className="hover-lift animate-fade-up group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-card/70 px-4 py-3 text-left text-sm text-card-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.03)] backdrop-blur-sm disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0">{s}</span>
                {starting === s ? (
                  <NeuralSpinner size={15} className="shrink-0" />
                ) : (
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-[color,transform] duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary-glow"
                    aria-hidden="true"
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/chat/")({
  component: NewChat,
});
