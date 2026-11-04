import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Composer } from "@/components/composer";
import { DestroMark } from "@/components/destro-logo";
import { profileQuery } from "@/lib/queries";
import { Sparkles, Laugh, Brain, Mountain, Dices, Wand2 } from "lucide-react";
import { useModelChoice } from "@/lib/use-default-model";

export const Route = createFileRoute("/_authenticated/chat/")({
  component: NewChat,
});

const SUGGESTIONS = [
  "Explain how transformers work, simply",
  "Write a Python script that renames files by date",
  "Help me plan a 3-day trip to Jaipur",
  "Draft a polite follow-up email to a client",
];

const FUN = [
  { icon: Sparkles, label: "Surprise me", prompts: ["Surprise me with 5 mind-blowing facts I've probably never heard. Make each one short and add an emoji.", "Tell me the strangest true fact about space, the ocean, or animals — then explain why it's true."] },
  { icon: Laugh, label: "Make me laugh", prompts: ["Tell me 3 clean, genuinely funny jokes in different styles: a pun, a one-liner and a short story.", "Write a funny short story about a mountain goat who becomes a famous chef."] },
  { icon: Brain, label: "Quick quiz", prompts: ["Give me a fun 5-question trivia quiz, one question at a time. Wait for my answer and keep score."] },
  { icon: Dices, label: "Would you rather", prompts: ["Let's play 'Would you rather'. Give me a hilarious dilemma, wait for my pick, then roast or praise my choice."] },
  { icon: Wand2, label: "Riddle me", prompts: ["Give me a clever riddle. Don't reveal the answer until I guess or say 'give up'."] },
  { icon: Mountain, label: "Calm moment", prompts: ["Guide me through a 1-minute calming breathing exercise set on a quiet mountain at sunrise.", "Share an inspiring, peaceful quote and a tiny reflection I can think about today."] },
];

function NewChat() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: profile } = useQuery(profileQuery);
  const [model, setModel] = useModelChoice();

  async function start(text: string) {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return navigate({ to: "/auth" });
    const { data, error } = await supabase
      .from("conversations")
      .insert({ user_id: u.user.id, model })
      .select("id")
      .single();
    if (error || !data) return toast.error("Couldn't start a new chat. Please try again.");
    sessionStorage.setItem(`destro-pending:${data.id}`, JSON.stringify({ text, model }));
    qc.invalidateQueries({ queryKey: ["conversations"] });
    navigate({ to: "/chat/$id", params: { id: data.id } });
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <DestroMark className="h-12 w-12 rounded-xl shadow-ember" />
        <h1 className="font-display mt-6 text-center text-3xl font-semibold text-foreground">
          {profile?.display_name ? `Hey ${profile.display_name}, what's on your mind?` : "What's on your mind?"}
        </h1>
        <div className="mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
          {FUN.map((f) => (
            <button key={f.label} onClick={() => start(f.prompts[Math.floor(Math.random() * f.prompts.length)] ?? f.prompts[0]!)} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-accent px-3 py-1.5 text-sm text-accent-foreground hover:border-primary">
              <f.icon className="h-4 w-4 text-primary" />{f.label}
            </button>
          ))}
        </div>
        <div className="mt-4 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => start(s)} className="rounded-xl border border-border bg-card px-4 py-3 text-left text-sm text-card-foreground hover:border-primary">
              {s}
            </button>
          ))}
        </div>
      </div>
      <Composer onSend={start} onStop={() => {}} streaming={false} model={model} onModel={setModel} autoFocus />
    </div>
  );
}
