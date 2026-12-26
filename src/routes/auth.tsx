import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, Mail, ShieldCheck } from "lucide-react";
import "@lovable.dev/cloud-auth-js/styles.css";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DestroWordmark } from "@/components/destro-logo";
import { NeuralSpinner } from "@/components/thinking-orb";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Destro AI" },
      { name: "description", content: "Sign in or create your Destro AI account." },
      { property: "og:title", content: "Sign in — Destro AI" },
      { property: "og:description", content: "Sign in or create your Destro AI account." },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

const MODE_COPY: Record<Mode, { title: string; subtitle: string; cta: string }> = {
  signin: {
    title: "Welcome back",
    subtitle: "Sign in to pick up where you left off.",
    cta: "Sign in",
  },
  signup: {
    title: "Create your account",
    subtitle: "A calmer, clearer way to think with AI.",
    cta: "Create account",
  },
  forgot: {
    title: "Reset your password",
    subtitle: "We'll email you a secure reset link.",
    cta: "Send reset link",
  },
};

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/chat", replace: true });
    });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session) navigate({ to: "/chat", replace: true });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else if (mode === "signup") {
        if (password.length < 8) throw new Error("Password must be at least 8 characters.");
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { name: name.trim().slice(0, 60) },
          },
        });
        if (error) throw error;
        setNotice("Check your email to confirm your account, then sign in.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setNotice("If that email has an account, a reset link is on its way.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function oauth(provider: "google" | "lovable") {
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: window.location.origin + "/auth",
      });
      if (result.error) {
        if (provider === "google") {
          // Fallback to direct Supabase Google OAuth if cloud broker redirect fails locally
          const { error: supaErr } = await supabase.auth.signInWithOAuth({
            provider: "google",
            options: {
              redirectTo: window.location.origin + "/chat",
            },
          });
          if (supaErr) throw supaErr;
          return;
        }
        throw result.error;
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "OAuth sign-in couldn't complete. Please use email & password or sign in on the hosted domain.",
      );
    } finally {
      setBusy(false);
    }
  }

  const copy = MODE_COPY[mode];

  return (
    <div className="animate-page-enter flex min-h-screen flex-1 flex-col items-center justify-center px-4 py-10">
      <Link
        to="/"
        className="animate-fade-up mb-8 rounded-2xl transition-transform duration-200 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Destro AI home"
      >
        <DestroWordmark />
      </Link>

      <div className="glass-card glow-border animate-fade-up delay-1 w-full max-w-sm rounded-3xl p-6 shadow-[0_30px_80px_-30px_rgb(0_0_0/0.9)] sm:p-7">
        <div className="mb-5 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary-glow shadow-[0_0_22px_-6px_rgb(var(--primary-rgb)/0.7)]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-card-foreground">
              {copy.title}
            </h1>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{copy.subtitle}</p>
          </div>
        </div>

        {notice && (
          <p
            role="status"
            aria-live="polite"
            className="animate-fade-up mb-4 rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm leading-relaxed text-primary-glow"
          >
            {notice}
          </p>
        )}

        {mode !== "forgot" && (
          <div className="mb-5 space-y-2">
            <Button
              type="button"
              variant="outline"
              className="w-full bg-surface/50"
              onClick={() => void oauth("google")}
              disabled={busy}
            >
              <GoogleGlyph />
              Continue with Google
            </Button>
            <button
              type="button"
              className="lovable-auth-button w-full"
              onClick={() => void oauth("lovable")}
              disabled={busy}
            >
              Continue with Lovable
            </button>
            <div className="flex items-center gap-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or
              <span className="h-px flex-1 bg-border" />
            </div>
          </div>
        )}

        <form onSubmit={submit} className="space-y-3.5">
          {mode === "signup" && (
            <div className="animate-fade-up space-y-1.5">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                autoComplete="name"
                placeholder="Your name"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                className="pl-9"
              />
            </div>
          </div>
          {mode !== "forgot" && (
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={mode === "signup" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-[color,background-color,transform] duration-200 hover:bg-accent hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}
          <Button type="submit" disabled={busy} className="!mt-5 w-full">
            {busy ? (
              <>
                <NeuralSpinner size={15} /> Please wait…
              </>
            ) : (
              copy.cta
            )}
          </Button>
        </form>

        <div className="mt-4 flex flex-col gap-1.5 text-center text-sm text-muted-foreground">
          {mode === "signin" && (
            <>
              <button
                type="button"
                className="cursor-pointer rounded-md py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  setMode("forgot");
                  setNotice(null);
                }}
              >
                Forgot password?
              </button>
              <button
                type="button"
                className="cursor-pointer rounded-md py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  setMode("signup");
                  setNotice(null);
                }}
              >
                New here? <span className="font-semibold text-primary-glow">Create an account</span>
              </button>
            </>
          )}
          {mode !== "signin" && (
            <button
              type="button"
              className="cursor-pointer rounded-md py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                setMode("signin");
                setNotice(null);
              }}
            >
              Back to sign in
            </button>
          )}
        </div>
      </div>
      <p className="animate-fade-up delay-2 mt-8 text-xs text-muted-foreground">
        Powered by Nexora Techs Dev
      </p>
    </div>
  );
}

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.92l-3.88-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.55.37-2.27v-3.1H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.37l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.63l4 3.1C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </svg>
  );
}
