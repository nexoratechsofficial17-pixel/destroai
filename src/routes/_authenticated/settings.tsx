import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Brain,
  Check,
  Moon,
  Palette,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  UserRound,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { profileQuery } from "@/lib/queries";
import { MODEL_TIERS, type ModelTier } from "@/lib/models";
import {
  ACCENTS,
  getAccent,
  getGlowEnabled,
  getTheme,
  setAccent,
  setGlowEnabled,
  setTheme,
  type Accent,
  type Theme,
} from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NeuralSpinner } from "@/components/thinking-orb";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Destro AI" },
      {
        name: "description",
        content: "Your Destro AI name, custom instructions, model and theme.",
      },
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
  const [theme, setThemeState] = useState<Theme>("dark");
  const [accent, setAccentState] = useState<Accent>("electric");
  const [glow, setGlowState] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setThemeState(getTheme());
    setAccentState(getAccent());
    setGlowState(getGlowEnabled());
  }, []);

  useEffect(() => {
    if (!data) return;
    setName(data.display_name ?? "");
    setInstr(data.custom_instructions ?? "");
    if (data.default_model in MODEL_TIERS) setModel(data.default_model as ModelTier);
  }, [data]);

  // --- AI memory (user-approved facts injected into chat when enabled) ---
  const { data: memoryEnabledRow } = useQuery({
    queryKey: ["memory-enabled", data?.id],
    enabled: !!data?.id,
    queryFn: async () => {
      const { data: row } = await supabase
        .from("profiles")
        .select("memory_enabled")
        .eq("id", data!.id)
        .maybeSingle();
      return row?.memory_enabled ?? false;
    },
  });
  const { data: memories } = useQuery({
    queryKey: ["memories", data?.id],
    enabled: !!data?.id,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("user_memories")
        .select("id, content, updated_at")
        .eq("user_id", data!.id)
        .order("updated_at", { ascending: false });
      if (error) throw new Error("Couldn't load memories.");
      return rows;
    },
  });
  const [memoryOn, setMemoryOn] = useState(false);
  const [newMemory, setNewMemory] = useState("");
  useEffect(() => {
    if (memoryEnabledRow !== undefined) setMemoryOn(memoryEnabledRow);
  }, [memoryEnabledRow]);

  async function toggleMemory(on: boolean) {
    setMemoryOn(on);
    if (!data) return;
    const { error } = await supabase
      .from("profiles")
      .update({ memory_enabled: on })
      .eq("id", data.id);
    if (error) {
      setMemoryOn(!on);
      toast.error("Couldn't change memory setting.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["memory-enabled", data.id] });
    toast.success(on ? "Memory on — Destro will use what you save below" : "Memory off");
  }

  async function addMemory() {
    const content = newMemory.trim().slice(0, 2000);
    if (!content || !data) return;
    const { error } = await supabase.from("user_memories").insert({ content });
    if (error) {
      toast.error("Couldn't save that memory.");
      return;
    }
    setNewMemory("");
    qc.invalidateQueries({ queryKey: ["memories", data.id] });
  }

  async function deleteMemory(id: string) {
    const { error } = await supabase.from("user_memories").delete().eq("id", id);
    if (error) {
      toast.error("Couldn't delete that memory.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["memories", data?.id] });
  }

  async function save() {
    if (!data) return;
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: name.trim().slice(0, 60) || null,
        custom_instructions: instr.slice(0, 4000),
        default_model: model,
      })
      .eq("id", data.id);
    setSaving(false);
    if (error) {
      toast.error("Couldn't save settings.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["profile"] });
    toast.success("Settings saved");
  }

  function chooseTheme(t: Theme) {
    setTheme(t);
    setThemeState(t);
  }

  function chooseAccent(a: Accent) {
    setAccent(a);
    setAccentState(a);
  }

  function toggleGlow(on: boolean) {
    setGlowEnabled(on);
    setGlowState(on);
  }

  return (
    <div className="animate-page-enter flex-1 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          to="/chat"
          className="group inline-flex items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
          Back to chats
        </Link>
        <div className="animate-fade-up mt-5">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
            Settings
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{data?.email}</p>
        </div>

        {/* Appearance — applies instantly and persists in this browser */}
        <section
          className="glass-card glow-border animate-fade-up delay-1 mt-7 rounded-2xl p-5 sm:p-6"
          aria-labelledby="appearance-heading"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary-glow">
              <Palette className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="appearance-heading"
                className="font-display text-base font-semibold text-card-foreground"
              >
                Appearance
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Changes apply right away and are remembered on this device.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-5">
            <div className="space-y-2.5">
              <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Theme
              </Label>
              <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Theme">
                {(["dark", "light"] as Theme[]).map((t) => {
                  const selected = theme === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => chooseTheme(t)}
                      className={`group relative cursor-pointer overflow-hidden rounded-xl border p-3 text-left transition-[border-color,background-color,box-shadow,transform] duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selected
                          ? "border-primary/70 bg-primary/10 shadow-[0_0_0_1px_rgb(var(--primary-rgb)/0.3),0_12px_30px_-18px_rgb(var(--primary-rgb)/0.7)]"
                          : "border-border bg-surface/45 hover:border-primary/40 hover:bg-accent/60"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`block h-16 overflow-hidden rounded-lg border ${
                          t === "dark"
                            ? "border-[#1E3354] bg-[#050810]"
                            : "border-[#c9d9ee] bg-[#f3f7fe]"
                        }`}
                      >
                        <span className="flex h-full">
                          <span
                            className={`flex w-1/4 flex-col gap-1 p-1.5 ${t === "dark" ? "bg-[#0a1428]" : "bg-white"}`}
                          >
                            <span className="h-1 w-3/4 rounded-full bg-[#1677FF]" />
                            <span
                              className={`h-1 w-full rounded-full ${t === "dark" ? "bg-[#1e3354]" : "bg-[#dbe7f6]"}`}
                            />
                            <span
                              className={`h-1 w-2/3 rounded-full ${t === "dark" ? "bg-[#1e3354]" : "bg-[#dbe7f6]"}`}
                            />
                          </span>
                          <span className="flex flex-1 flex-col justify-end gap-1 p-1.5">
                            <span className="ml-auto h-2.5 w-1/2 rounded-md rounded-br-sm bg-[#1677FF]" />
                            <span
                              className={`h-4 w-4/5 rounded-md rounded-tl-sm ${t === "dark" ? "bg-[#101c32]" : "bg-white"}`}
                            />
                          </span>
                        </span>
                      </span>
                      <span className="mt-2.5 flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        {t === "dark" ? (
                          <Moon className="h-3.5 w-3.5 text-primary-glow" />
                        ) : (
                          <Sun className="h-3.5 w-3.5 text-primary-glow" />
                        )}
                        {t === "dark" ? "Midnight" : "Morning mist"}
                        {selected && (
                          <Check className="animate-pop-in ml-auto h-4 w-4 text-primary-glow" />
                        )}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {t === "dark" ? "Deep blue + black peaks" : "Crisp blue-white daylight"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Accent color
              </Label>
              <div
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                role="group"
                aria-label="Accent color"
              >
                {ACCENTS.map((a) => {
                  const selected = accent === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => chooseAccent(a.id)}
                      className={`group relative cursor-pointer rounded-xl border p-3 text-left transition-[border-color,background-color,box-shadow,transform] duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selected
                          ? "border-primary/70 bg-primary/10 shadow-[0_0_0_1px_rgb(var(--primary-rgb)/0.3),0_10px_26px_-16px_rgb(var(--primary-rgb)/0.7)]"
                          : "border-border bg-surface/45 hover:border-primary/40 hover:bg-accent/60"
                      }`}
                    >
                      <span className="flex items-center justify-between">
                        <span
                          className="h-6 w-6 rounded-full ring-1 ring-white/15 transition-transform duration-200 group-hover:scale-110"
                          style={{
                            background: `linear-gradient(135deg, ${a.glow}, ${a.swatch})`,
                            boxShadow: `0 0 14px -2px ${a.swatch}`,
                          }}
                          aria-hidden="true"
                        />
                        {selected && (
                          <Check className="animate-pop-in h-3.5 w-3.5 text-primary-glow" />
                        )}
                      </span>
                      <span className="mt-2 block text-sm font-semibold text-foreground">
                        {a.label}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                        {a.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-border/80 bg-surface/45 p-3.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <Sparkles
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary-glow"
                  aria-hidden="true"
                />
                <div>
                  <Label
                    htmlFor="ambient-glow"
                    className="cursor-pointer text-sm font-semibold text-foreground"
                  >
                    Ambient glow
                  </Label>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Soft drifting blue light and a gentle cursor-follow glow behind the app.
                  </p>
                </div>
              </div>
              <Switch
                id="ambient-glow"
                checked={glow}
                onCheckedChange={toggleGlow}
                aria-label="Ambient glow"
              />
            </div>
          </div>
        </section>

        {/* Profile + model */}
        <section
          className="glass-card animate-fade-up delay-2 mt-5 rounded-2xl p-5 sm:p-6"
          aria-labelledby="profile-heading"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary-glow">
              <UserRound className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="profile-heading"
                className="font-display text-base font-semibold text-card-foreground"
              >
                Profile &amp; model
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Personalise how Destro addresses you and which model it starts with.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="name">Display name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                placeholder="What should Destro call you?"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="instr">Custom instructions</Label>
              <Textarea
                id="instr"
                rows={5}
                value={instr}
                onChange={(e) => setInstr(e.target.value)}
                maxLength={4000}
                placeholder="e.g. Keep answers short and use simple words."
              />
              <p className="text-[11px] text-muted-foreground">
                {instr.length.toLocaleString()} / 4,000
              </p>
            </div>
            <div className="space-y-2">
              <Label>Default model</Label>
              <div className="grid gap-2.5 sm:grid-cols-3" role="group" aria-label="Default model">
                {(Object.keys(MODEL_TIERS) as ModelTier[]).map((k) => {
                  const selected = model === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setModel(k)}
                      className={`relative cursor-pointer rounded-xl border p-3.5 text-left transition-[border-color,background-color,box-shadow,transform] duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selected
                          ? "border-primary/70 bg-primary/10 shadow-[0_0_0_1px_rgb(var(--primary-rgb)/0.3),0_10px_26px_-16px_rgb(var(--primary-rgb)/0.65)]"
                          : "border-border bg-surface/45 hover:border-primary/40 hover:bg-accent/60"
                      }`}
                    >
                      <span className="flex items-center justify-between">
                        <span className="font-display text-sm font-semibold text-foreground">
                          {MODEL_TIERS[k].label}
                        </span>
                        {selected && <Check className="animate-pop-in h-4 w-4 text-primary-glow" />}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {MODEL_TIERS[k].hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <Button onClick={() => void save()} disabled={saving || !data} className="min-w-40">
              {saving ? (
                <>
                  <NeuralSpinner size={15} /> Saving…
                </>
              ) : (
                "Save changes"
              )}
            </Button>
          </div>
        </section>

        {/* AI memory — user-approved, editable, isolated per account */}
        <section
          className="glass-card animate-fade-up delay-3 mt-5 rounded-2xl p-5 sm:p-6"
          aria-labelledby="memory-heading"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary-glow">
                <Brain className="h-4 w-4" />
              </span>
              <div>
                <h2
                  id="memory-heading"
                  className="font-display text-base font-semibold text-card-foreground"
                >
                  AI memory
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Facts you approve here are included in your chats so Destro knows your preferences
                  and ongoing work. Stored only on your account — inspect, edit or delete anything,
                  anytime.
                </p>
              </div>
            </div>
            <Switch
              checked={memoryOn}
              onCheckedChange={(on) => void toggleMemory(on)}
              aria-label="Enable AI memory in chats"
            />
          </div>

          <div className="mt-5 space-y-2.5">
            {(memories ?? []).map((m) => (
              <div
                key={m.id}
                className="group flex items-start justify-between gap-3 rounded-xl border border-border/80 bg-surface/45 px-3.5 py-2.5"
              >
                <p className="min-w-0 text-sm leading-relaxed text-foreground/90">{m.content}</p>
                <button
                  type="button"
                  onClick={() => void deleteMemory(m.id)}
                  aria-label="Delete this memory"
                  className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {memories?.length === 0 && (
              <p className="rounded-xl border border-dashed border-border px-3.5 py-4 text-center text-xs text-muted-foreground">
                No memories saved yet. Add facts like “I’m preparing for a data analyst interview”
                or “Prefer answers with examples”.
              </p>
            )}
          </div>

          <div className="mt-4 flex items-start gap-2">
            <Textarea
              value={newMemory}
              onChange={(e) => setNewMemory(e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder="Something Destro should remember…"
              aria-label="New memory"
              className="resize-none"
            />
            <Button
              type="button"
              onClick={() => void addMemory()}
              disabled={!newMemory.trim()}
              className="shrink-0 gap-1.5"
            >
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            {newMemory.length.toLocaleString()} / 2,000 · Memory is off by default and only used
            when switched on above.
          </p>
        </section>
      </div>
    </div>
  );
}
