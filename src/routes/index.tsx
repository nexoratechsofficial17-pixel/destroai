import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { ArrowRight, MessageSquareText, Brain, Zap } from "lucide-react";
import { DestroWordmark, DestroMark } from "@/components/destro-logo";
import { Button } from "@/components/ui/button";
import mountains from "@/assets/mountains.jpg";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Destro AI — Your AI assistant by Nexora Techs Dev" },
      { name: "description", content: "Ask anything and get clear, streaming answers from Destro AI. Saved chats, custom instructions, and three model speeds." },
      { property: "og:title", content: "Destro AI — Your AI assistant" },
      { property: "og:description", content: "Breathe. Ask. Clear answers, saved chats, and three model speeds. Powered by Nexora Techs Dev." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/chat", replace: true });
    });
  }, [navigate]);

  const features = [
    { icon: MessageSquareText, title: "Real conversations", text: "Streaming answers with code, tables and full history that follows you across devices." },
    { icon: Zap, title: "Three speeds", text: "Pick Fast, Balanced or Deep depending on how hard the question is." },
    { icon: Brain, title: "Knows you", text: "Custom instructions shape every reply the way you like it." },
  ];

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <img src={mountains} alt="" width={1920} height={1088} className="pointer-events-none absolute inset-x-0 top-0 h-[720px] w-full object-cover opacity-60" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[720px] bg-gradient-to-b from-background/40 via-background/50 to-background" />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <DestroWordmark />
        <Button asChild variant="ghost">
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>
      <main className="relative mx-auto max-w-4xl px-6 pb-24 pt-20 text-center">
        <DestroMark className="mx-auto h-16 w-16 shadow-ember rounded-2xl" />
        <h1 className="font-display mt-8 text-5xl font-semibold leading-tight text-foreground sm:text-6xl">
          Breathe. Ask.
          <br />
          <span className="bg-ember bg-clip-text text-transparent">Find clarity.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground">
          A calm, clear-minded assistant for writing, coding, learning and thinking things through — like a quiet morning in the mountains.
        </p>
        <Button asChild size="lg" className="mt-10 bg-ember shadow-ember hover:opacity-90">
          <Link to="/auth">
            Start chatting <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
        <div className="mt-24 grid gap-4 text-left sm:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="rounded-2xl border border-border bg-card/80 p-6 backdrop-blur">
              <f.icon className="h-5 w-5 text-primary" />
              <h3 className="font-display mt-4 font-semibold text-card-foreground">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </main>
      <footer className="relative border-t border-border py-6 text-center text-sm text-muted-foreground">
        Powered by Nexora Techs Dev
      </footer>
    </div>
  );
}
