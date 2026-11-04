import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { profileQuery } from "@/lib/queries";
import { MODEL_TIERS, type ModelTier } from "@/lib/models";
import { getTheme, setTheme, type Theme } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Destro AI" },
      { name: "description", content: "Your Destro AI name, custom instructions, model and theme." },
      { property: "og:title", content: "Settings — Destro AI" },
      { property: "og:description", content: "Personalise how Destro AI answers you." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const qc = useQueryClient();
  const { data } = useQuery(profileQuery);
  const [name, setName] = useState("");
  const [instr, setInstr] = useState("");
  const [model, setModel] = useState<ModelTier>("balanced");
  const [theme, setT] = useState<Theme>("dark");
  const [saving, setSaving] = useState(false);

  useEffect(() => setT(getTheme()), []);
  useEffect(() => {
    if (!data) return;
    setName(data.display_name ?? "");
    setInstr(data.custom_instructions ?? "");
    if (data.default_model in MODEL_TIERS) setModel(data.default_model as ModelTier);
  }, [data]);

  async function save() {
    if (!data) return;
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.trim().slice(0, 60) || null, custom_instructions: instr.slice(0, 4000), default_model: model })
      .eq("id", data.id);
    setSaving(false);
    if (error) { toast.error("Couldn't save settings."); return; }
    qc.invalidateQueries({ queryKey: ["profile"] });
    toast.success("Settings saved");
  }

  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <Link to="/chat" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />Back to chats
        </Link>
        <h1 className="font-display mt-6 text-3xl font-semibold">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">{data?.email}</p>
        <div className="mt-8 space-y-6 rounded-2xl border border-border bg-card p-6">
          <div className="space-y-2">
            <Label htmlFor="name">Display name</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="instr">Custom instructions</Label>
            <Textarea id="instr" rows={5} value={instr} onChange={(e) => setInstr(e.target.value)} maxLength={4000} placeholder="e.g. Keep answers short and use simple words." />
          </div>
          <div className="space-y-2">
            <Label>Default model</Label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(MODEL_TIERS) as ModelTier[]).map((k) => (
                <button key={k} onClick={() => setModel(k)} className={`rounded-xl border p-3 text-left text-sm ${model === k ? "border-primary bg-accent" : "border-border hover:bg-muted"}`}>
                  <div className="font-medium">{MODEL_TIERS[k].label}</div>
                  <div className="text-xs text-muted-foreground">{MODEL_TIERS[k].hint}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label>Theme</Label>
            <div className="grid grid-cols-2 gap-2">
              {(["dark", "light"] as Theme[]).map((t) => (
                <button key={t} onClick={() => { setTheme(t); setT(t); }} className={`rounded-xl border p-3 text-sm capitalize ${theme === t ? "border-primary bg-accent" : "border-border hover:bg-muted"}`}>
                  {t === "dark" ? "Night peaks" : "Morning mist"}
                </button>
              ))}
            </div>
          </div>
          <Button onClick={save} disabled={saving || !data} className="bg-ember hover:opacity-90">{saving ? "Saving…" : "Save changes"}</Button>
        </div>
      </div>
    </div>
  );
}
