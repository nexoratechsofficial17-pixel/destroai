import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DestroWordmark } from "@/components/destro-logo";
import { NeuralSpinner } from "@/components/thinking-orb";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Set a new password — Destro AI" },
      { name: "description", content: "Choose a new password for your Destro AI account." },
      { property: "og:title", content: "Set a new password — Destro AI" },
      { property: "og:description", content: "Choose a new password for your Destro AI account." },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      toast.error(error.message || "The reset link may have expired. Request a new one.");
      return;
    }
    toast.success("Password updated.");
    navigate({ to: "/chat" });
  }

  return (
    <div className="animate-page-enter flex min-h-screen flex-1 flex-col items-center justify-center px-4 py-10">
      <div className="animate-fade-up mb-8">
        <DestroWordmark />
      </div>
      <form
        onSubmit={submit}
        className="glass-card glow-border animate-fade-up delay-1 w-full max-w-sm space-y-4 rounded-3xl p-6 sm:p-7"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary-glow shadow-[0_0_22px_-6px_rgb(var(--primary-rgb)/0.7)]">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-card-foreground">
              Set a new password
            </h1>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              Choose something strong — at least 8 characters.
            </p>
          </div>
        </div>
        <div className="space-y-1.5 pt-1">
          <Label htmlFor="pw">New password</Label>
          <Input
            id="pw"
            type="password"
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />
        </div>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? (
            <>
              <NeuralSpinner size={15} /> Saving…
            </>
          ) : (
            "Update password"
          )}
        </Button>
      </form>
      <p className="mt-8 text-xs text-muted-foreground">Powered by Nexora Techs Dev</p>
    </div>
  );
}
