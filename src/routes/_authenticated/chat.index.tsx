import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Composer } from "@/components/composer";
import { DestroMark } from "@/components/destro-logo";
import { profileQuery } from "@/lib/queries";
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
        <div className="mt-8 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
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
