import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { EducationalLevel, Subject } from "@/lib/study-mode";

export function StudyTutor({ subject, level }: { subject: Subject; level: EducationalLevel }) {
  const [topic, setTopic] = useState("");
  const [starting, setStarting] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  async function ask(kind: string) {
    if (!topic.trim() || starting) return;
    setStarting(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const user = session.session?.user;
      if (!user) { await navigate({ to: "/auth" }); return; }
      const { data, error } = await supabase.from("conversations")
        .insert({ user_id: user.id, model: "balanced" }).select("id").single();
      if (error || !data) throw new Error("Couldn't start the study conversation.");
      const text = kind + " on " + topic.trim() + ". Subject: " + subject +
        ". Learner level: " + level.replace("_", " ") + ".";
      sessionStorage.setItem("destro-pending:" + data.id, JSON.stringify({
        text, model: "balanced", toolMode: "school",
      }));
      qc.invalidateQueries({ queryKey: ["conversations"] });
      await navigate({ to: "/chat/$id", params: { id: data.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't start the tutor.");
    } finally { setStarting(false); }
  }
  return <section className="glass-card mt-6 space-y-3 rounded-2xl p-5" aria-label="AI study tutor">
    <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-5 w-5 text-primary" /> AI study tutor</h2>
    <p className="text-sm text-muted-foreground">Use the subject and level selected below for a personalized lesson or practice session in chat.</p>
    <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Enter a topic, e.g. quadratic equations"
      aria-label="Study topic" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
    <div className="flex flex-wrap gap-2">
      {["Explain a lesson", "Quiz me", "Make flashcards", "Prepare me for an exam"].map((kind) =>
        <button key={kind} type="button" disabled={!topic.trim() || starting} onClick={() => void ask(kind)}
          className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent disabled:opacity-40">{kind}</button>)}
    </div>
  </section>;
}
