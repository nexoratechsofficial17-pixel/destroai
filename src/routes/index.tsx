import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { ArrowRight, Brain, MessageSquareText, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { DestroWordmark, DestroMark } from "@/components/destro-logo";
import { DestroPortal } from "@/components/destro-portal";
import { Button } from "@/components/ui/button";
import mountains from "@/assets/mountains.jpg";
import { supabase } from "@/integrations/supabase/client";
import { MODEL_TIERS, type ModelTier } from "@/lib/models";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Destro AI — Your AI assistant by Nexora Techs Dev" },
      {
        name: "description",
        content:
          "Ask anything and get clear, streaming answers from Destro AI. Saved chats, custom instructions, and three model speeds.",
      },
      { property: "og:title", content: "Destro AI — Your AI assistant" },
      {
        property: "og:description",
        content:
          "Breathe. Ask. Clear answers, saved chats, and three model speeds. Powered by Nexora Techs Dev.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

/** Style helper for CSS custom properties (e.g. animation stagger indexes). */
function vars(values: Record<string, string | number>): CSSProperties {
  return values as CSSProperties;
}

/** useLayoutEffect on the client, useEffect during SSR (avoids hydration warnings). */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const FEATURES = [
  {
    icon: MessageSquareText,
    title: "Real conversations",
    text: "Streaming answers with code, tables and math. Full history that follows you across devices, with pinning, search and editing.",
  },
  {
    icon: Zap,
    title: "Three speeds",
    text: "Pick Fast, Balanced or Deep depending on how hard the question is — switch right from the composer.",
  },
  {
    icon: Brain,
    title: "Knows you",
    text: "Custom instructions shape every reply the way you like it, and your default model is remembered.",
  },
];

function SpotlightCard({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--spot-x", `${(e.clientX - r.left).toFixed(0)}px`);
    el.style.setProperty("--spot-y", `${(e.clientY - r.top).toFixed(0)}px`);
  }

  return (
    <div
      ref={ref}
      onPointerMove={onPointerMove}
      style={style}
      data-magnetic=""
      data-fx-card=""
      className={`hover-lift glass-card glow-border group relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            "radial-gradient(240px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgb(var(--primary-rgb) / 0.18), transparent 72%)",
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

function Landing() {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const [portal, setPortal] = useState(false);
  const [heroPhase, setHeroPhase] = useState<"pending" | "run">("run");

  // Play the Destro Portal intro on every visit to the landing page, then
  // redirect signed-in users straight to their chat workspace.
  // The portal appears IMMEDIATELY — session check runs in parallel after.
  // If the user is already signed in, they're redirected after the portal fades.
  useIsoLayoutEffect(() => {
    let cancelled = false;
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    // Show portal immediately — this is the key fix: portal plays on every visit
    setHeroPhase("pending");
    setPortal(true);

    // Session check runs in parallel; if signed in, redirect after portal completes
    supabase.auth
      .getSession()
      .then(({ data }) => {
        // data.session may be set after hydration; portal handles the redirect
      })
      .catch(() => {
        // ignore errors, portal still plays
      });

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const handlePortalDone = useCallback(() => {
    setPortal(false);
    setHeroPhase("run");
  }, []);

  // Reveal sections on scroll, staggering feature cards once the intro is over.
  useEffect(() => {
    if (portal || heroPhase !== "run") return;
    const root = rootRef.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>(".reveal"));
    if (items.length === 0) return;
    if (typeof IntersectionObserver === "undefined") {
      items.forEach((el) => el.classList.add("is-revealed"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [portal, heroPhase]);

  return (
    <div ref={rootRef} className="hero-stage relative min-h-screen flex-1" data-hero={heroPhase}>
      {portal && <DestroPortal onDone={handlePortalDone} />}

      {/* Mountain backdrop tinted midnight blue */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[760px] overflow-hidden"
        aria-hidden="true"
      >
        <img
          src={mountains}
          alt=""
          width={1920}
          height={1088}
          className="h-full w-full object-cover opacity-[0.12] [mask-image:linear-gradient(to_bottom,black_20%,transparent_95%)] dark:opacity-[0.22]"
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgb(var(--primary-rgb)/0.26),transparent_70%)]" />
        <div className="absolute inset-0 bg-linear-to-b from-transparent via-background/40 to-background" />
      </div>

      <header className="glass-header sticky top-0 z-30 border-b border-border/60">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <DestroWordmark />
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button asChild variant="ghost" size="sm" className="fx-btn">
              <Link to="/auth">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/auth">
                Get started <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative">
        <section className="mx-auto max-w-4xl px-4 pb-16 pt-14 text-center sm:px-6 sm:pt-20">
          <div
            className="hero-anim inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary-glow shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] backdrop-blur"
            style={vars({ "--hero-delay": "0ms" })}
          >
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-glow opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary-glow" />
            </span>
            Destro AI · by Nexora Techs Dev
          </div>

          <div className="hero-mark mt-9">
            <span className="hero-aura" aria-hidden="true" />
            <div className="hero-mark-frame">
              <DestroMark className="animate-float relative h-20 w-20 rounded-[1.5rem] drop-shadow-[0_0_26px_rgba(22,119,255,0.55)]" />
              <span className="hero-sheen" aria-hidden="true" />
            </div>
          </div>

          <h1 className="font-display mt-8 text-4xl font-semibold leading-[1.08] tracking-tight text-foreground sm:text-6xl">
            <span className="hero-line">
              <span className="hero-word-wrap">
                <span className="hero-word" style={vars({ "--wi": 0 })}>
                  Breathe.
                </span>
              </span>{" "}
              <span className="hero-word-wrap">
                <span className="hero-word" style={vars({ "--wi": 1 })}>
                  Ask.
                </span>
              </span>
            </span>
            <span className="hero-line hero-line-accent">
              <span className="hero-word-wrap">
                <span className="hero-word" style={vars({ "--wi": 2 })}>
                  Find
                </span>
              </span>{" "}
              <span className="hero-word-wrap">
                <span className="hero-word" style={vars({ "--wi": 3 })}>
                  clarity.
                </span>
              </span>
            </span>
          </h1>
          <p
            className="hero-anim mx-auto mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg"
            style={vars({ "--hero-delay": "330ms" })}
          >
            A calm, clear-minded assistant for writing, coding, learning and thinking things through
            — like a quiet morning in the mountains, lit by electric blue.
          </p>

          <div
            className="hero-anim mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
            style={vars({ "--hero-delay": "430ms" })}
          >
            <Button asChild size="lg" className="group w-full sm:w-auto">
              <Link to="/auth">
                <Sparkles className="h-4 w-4 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110" />
                Start chatting
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="fx-btn w-full bg-card/40 backdrop-blur sm:w-auto"
            >
              <a href="#features">Explore features</a>
            </Button>
          </div>

          <div
            className="hero-anim mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground"
            style={vars({ "--hero-delay": "530ms" })}
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-primary-glow shadow-[0_0_8px_rgb(var(--primary-rgb)/0.9)]" />
              Streaming answers
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-primary-glow shadow-[0_0_8px_rgb(var(--primary-rgb)/0.9)]" />
              Saved chat history
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-primary-glow shadow-[0_0_8px_rgb(var(--primary-rgb)/0.9)]" />
              Custom instructions
            </span>
          </div>
        </section>

        <section
          id="features"
          className="mx-auto max-w-5xl scroll-mt-20 px-4 pb-20 sm:px-6"
          aria-labelledby="features-heading"
        >
          <div className="reveal mb-8 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary-glow">
              Why Destro
            </p>
            <h2
              id="features-heading"
              className="font-display mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              Everything you need to think clearly
            </h2>
          </div>

          <div className="grid gap-4 text-left sm:grid-cols-3">
            {FEATURES.map((f, i) => (
              <SpotlightCard
                key={f.title}
                className="reveal rounded-2xl p-6"
                style={vars({ "--reveal-delay": `${i * 110}ms` })}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary-glow shadow-[0_0_22px_-6px_rgb(var(--primary-rgb)/0.7)] transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3">
                  <f.icon className="h-5 w-5" />
                </span>
                <h3 className="font-display mt-4 text-base font-semibold text-card-foreground">
                  {f.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </SpotlightCard>
            ))}
          </div>

          <div
            className="glass-card reveal mt-5 rounded-2xl p-5 sm:p-6"
            style={vars({ "--reveal-delay": "360ms" })}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary-glow">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="font-display text-sm font-semibold text-card-foreground">
                    Three speeds, one assistant
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Choose the depth your question deserves — right from the chat box.
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
              {(Object.keys(MODEL_TIERS) as ModelTier[]).map((k, i) => (
                <div
                  key={k}
                  className="group rounded-xl border border-border/80 bg-surface/50 p-3.5 transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:bg-surface/75"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-primary/15 text-[10px] font-bold text-primary-glow">
                      {i + 1}
                    </span>
                    <span className="font-display text-sm font-semibold text-foreground">
                      {MODEL_TIERS[k].label}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">{MODEL_TIERS[k].hint}</p>
                  <p className="mt-2 truncate font-mono text-[10px] text-muted-foreground/70">
                    {MODEL_TIERS[k].slug}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="relative border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <DestroWordmark className="scale-90" />
          <p>Powered by Nexora Techs Dev</p>
        </div>
      </footer>
    </div>
  );
}
