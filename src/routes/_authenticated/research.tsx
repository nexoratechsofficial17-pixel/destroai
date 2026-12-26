import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Download, Loader2, Play, Square, Telescope } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { streamResearchSession } from "@/lib/research/client";
import type { ResearchEvent, ResearchSource } from "@/lib/research/types";
import type { Disagreement } from "@/lib/research/citations";
import { sourceFollowUp, type BrowsingDepth } from "@/lib/research/browsing";
import { linkResearchCitations } from "@/lib/research/workspace";
import { Markdown } from "@/components/markdown";
import { ResearchSources } from "@/components/research-sources";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/research")({
  head: () => ({
    meta: [
      { title: "Research — Destro AI" },
      {
        name: "description",
        content: "Deep web research with cited sources, powered by Destro AI.",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { question?: string } => ({
    question: typeof search["question"] === "string" ? search["question"] : "",
  }),
  component: ResearchRoute,
});

type ResearchMode = "quick" | "browse" | "research" | "fact-check";
type SessionRow = {
  id: string;
  question: string;
  mode: string;
  status: string;
  sub_questions: unknown;
  sources: unknown;
  disagreements: unknown;
  report: string;
  error: string | null;
  updated_at: string;
};

function asSources(v: unknown): ResearchSource[] {
  return Array.isArray(v) ? (v as ResearchSource[]) : [];
}
function asStrings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
}
function asDisagreements(v: unknown): Disagreement[] {
  return Array.isArray(v) ? (v as Disagreement[]) : [];
}

function downloadText(filename: string, content: string, type = "text/markdown;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ResearchRoute() {
  const { question } = Route.useSearch();
  return <ResearchPage initialQuestion={question} />;
}

export function ResearchPage({ initialQuestion = "", agent = false }: {
  initialQuestion?: string | undefined;
  agent?: boolean;
}) {
  const qc = useQueryClient();
  const [question, setQuestion] = useState(initialQuestion);
  const [mode, setMode] = useState<ResearchMode>(agent ? "browse" : "research");
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [activity, setActivity] = useState<string[]>([]);
  const [subs, setSubs] = useState<string[]>([]);
  const [sources, setSources] = useState<ResearchSource[]>([]);
  const [report, setReport] = useState("");
  const [disagreements, setDisagreements] = useState<Disagreement[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const { data: history } = useQuery({
    queryKey: ["research-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("research_sessions")
        .select(
          "id, question, mode, status, sub_questions, sources, disagreements, report, error, updated_at",
        )
        .order("updated_at", { ascending: false })
        .limit(30);
      if (error) throw new Error("Couldn't load research history.");
      return data as SessionRow[];
    },
  });

  useEffect(() => () => abortRef.current?.abort(), []);

  function loadSession(row: SessionRow) {
    if (running) return;
    setCurrentId(row.id);
    setQuestion(row.question);
    setSubs(asStrings(row.sub_questions));
    setSources(asSources(row.sources));
    setDisagreements(asDisagreements(row.disagreements));
    setReport(row.report ?? "");
    setStatusText(row.error ?? (row.status === "done" ? "Done" : ""));
  }

  async function run(override?: string, overrideDepth?: BrowsingDepth) {
    const q = (override ?? question).trim();
    if (!q || running) return;
    setRunning(true);
    setSubs([]);
    setSources([]);
    setReport("");
    setDisagreements([]);
    setActivity([]);
    setStatusText("Starting…");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const { data: inserted, error: insErr } = await supabase
        .from("research_sessions")
        .insert({ question: q.slice(0, 2000), mode: mode === "fact-check" ? "fact-check" : "research" })
        .select("id")
        .single();
      if (insErr || !inserted) throw new Error("Couldn't save this research session.");
      setCurrentId(inserted.id);
      await streamResearchSession(
        inserted.id,
        (ev: ResearchEvent) => {
          switch (ev.type) {
            case "status":
              setStatusText(ev.text);
              setActivity((prev) => [...prev, ev.text].slice(-30));
              break;
            case "subquestions":
              setSubs(ev.items);
              break;
            case "source":
              setSources((prev) =>
                prev.some((s) => s.n === ev.source.n) ? prev : [...prev, ev.source],
              );
              break;
            case "report":
              setReport(ev.text);
              break;
            case "disagreements":
              setDisagreements(ev.items);
              break;
            case "error":
              throw new Error(ev.message);
          }
        },
        ac.signal,
        overrideDepth ?? (mode === "quick" || mode === "browse" ? mode : "deep"),
      );
      setStatusText("Done");
    } catch (e) {
      if (!ac.signal.aborted)
        toast.error(e instanceof Error ? e.message : "Research failed. Please try again.");
      setStatusText(ac.signal.aborted ? "Stopped" : "Failed");
    } finally {
      setRunning(false);
      abortRef.current = null;
      qc.invalidateQueries({ queryKey: ["research-sessions"] });
    }
  }

  function exportMarkdown() {
    if (!report.trim()) return;
    const sourceList = sources.map((s) => `${s.n}. [${s.title}](${s.url})`).join("\n");
    const md = `# ${question.trim()}\n\n${report.trim()}\n\n## Sources\n\n${sourceList}\n`;
    downloadText("destro-research-report.md", md);
  }

  return (
    <div className="animate-page-enter min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-4xl">
        <Link
          to="/chat"
          className="group inline-flex items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
          Back to chats
        </Link>

        <div className="animate-fade-up mt-5 flex items-start gap-3">
          <span className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary-glow">
            <Telescope className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
              {agent ? "Browsing Agent" : "Deep Research"}
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Search the web, review retrieved evidence, and follow source links in a cited answer.
            </p>
          </div>
        </div>

        <section className="glass-card glow-border animate-fade-up delay-1 mt-7 rounded-2xl p-5 sm:p-6">
          <label htmlFor="research-question" className="sr-only">
            Research question
          </label>
          <Textarea
            id="research-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="e.g. What changed in India's EV battery policy this year? Or paste a claim to fact-check…"
            className="resize-none"
            disabled={running}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Select
              value={mode}
              onValueChange={(v) => setMode(v as ResearchMode)}
              disabled={running}
            >
              <SelectTrigger className="w-[180px]" aria-label="Research mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="quick">Quick search</SelectItem>
                <SelectItem value="browse">Live browse</SelectItem>
                <SelectItem value="research">Deep research</SelectItem>
                <SelectItem value="fact-check">Fact-check a claim</SelectItem>
              </SelectContent>
            </Select>
            {running ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => abortRef.current?.abort()}
                className="gap-2"
              >
                <Square className="h-4 w-4" /> Stop
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => void run()}
                disabled={!question.trim()}
                className="btn-gradient gap-2"
              >
                <Play className="h-4 w-4" /> Run research
              </Button>
            )}
            {report.trim() && !running && (
              <Button type="button" variant="outline" onClick={() => {
                void navigator.clipboard.writeText(report).then(() => toast.success("Answer copied"))
                  .catch(() => toast.error("Couldn't copy the answer."));
              }}>Copy answer</Button>
            )}
            {report.trim() && !running && (
              <Button type="button" variant="outline" onClick={exportMarkdown} className="gap-2">
                <Download className="h-4 w-4" /> Export report (.md)
              </Button>
            )}
            {statusText && (
              <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                {running && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary-glow" />}
                {statusText}
              </span>
            )}
          </div>
          {subs.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              {subs.map((s) => (
                <li key={s} className="flex gap-2">
                  <span className="text-primary-glow">•</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {activity.length > 0 && (
          <details className="glass-card mt-4 rounded-xl p-4 text-sm">
            <summary className="cursor-pointer font-medium">Browsing activity</summary>
            <ol className="mt-3 space-y-1 text-muted-foreground">
              {activity.map((entry, index) => <li key={index}>{entry}</li>)}
            </ol>
          </details>
        )}

        {sources.length > 0 && (
          <div className="animate-fade-up mt-6">
            <ResearchSources sources={sources} onFollowUp={running ? undefined : (source) => {
              const next = sourceFollowUp(source.title, source.url, "Summarize this article using the available evidence.");
              setQuestion(next);
              void run(next, "browse");
            }} />
          </div>
        )}

        {disagreements.length > 0 && (
          <section
            className="glass-card animate-fade-up mt-6 rounded-2xl p-5 sm:p-6"
            aria-label="Source disagreements"
          >
            <h2 className="font-display text-sm font-semibold text-foreground">
              Where sources disagree
            </h2>
            <div className="mt-3 space-y-3">
              {disagreements.map((d, i) => (
                <div key={i} className="rounded-xl border border-border/70 bg-surface/60 p-3.5">
                  <p className="text-sm font-medium text-foreground">{d.claim}</p>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {d.sides.map((side, j) => (
                      <li key={j}>
                        {side.position}{" "}
                        <span className="text-primary-glow">
                          ({side.sources.map((n) => `[${n}]`).join(" ")})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {report.trim() && (
          <section
            className="glass-card glow-border animate-fade-up mt-6 rounded-2xl p-5 sm:p-6"
            aria-label="Research report"
          >
            <Markdown>{linkResearchCitations(report, sources)}</Markdown>
          </section>
        )}

        {history && history.length > 0 && (
          <section className="mt-8" aria-label="Research history">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              History
            </h2>
            <div className="mt-3 space-y-2">
              {history.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => loadSession(row)}
                  disabled={running}
                  className={`hover-lift flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                    currentId === row.id
                      ? "border-primary/50 bg-primary/10 text-foreground"
                      : "border-border bg-card/70 text-card-foreground hover:border-primary/40"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{row.question}</span>
                    <span className="mt-0.5 block text-xs capitalize text-muted-foreground">
                      {row.mode === "fact-check" ? "Fact-check" : "Research"} ·{" "}
                      {row.status === "done"
                        ? "Done"
                        : row.status === "error"
                          ? "Failed"
                          : row.status}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
