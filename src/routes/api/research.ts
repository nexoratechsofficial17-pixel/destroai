import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { streamChatCompletion, generateChatCompletion, GatewayError } from "@lovable.dev/ai-gateway";
import type { Database, Json } from "@/integrations/supabase/types";
import { MODEL_TIERS } from "@/lib/models";
import { searchAndFetch, FirecrawlError, type WebPage } from "@/lib/research/firecrawl.server";
import { classifySource } from "@/lib/research/source-trust";
import { sanitizeCitations, validateDisagreements, extractJson } from "@/lib/research/citations";
import type { ResearchEvent, ResearchSource } from "@/lib/research/types";

const MAX_SOURCES = 10;
const PER_PAGE_CHARS = 6000;

function json(status: number, error: string) {
  return Response.json({ error }, { status });
}

function userClient(token: string) {
  return createClient<Database>(process.env["SUPABASE_URL"]!, process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function aiMessage(e: unknown) {
  if (e instanceof FirecrawlError) return e.message;
  if (e instanceof GatewayError) {
    if (e.httpStatus === 429) return "The AI is busy right now. Please wait a moment and try again.";
    if (e.httpStatus === 402) return "AI credits are used up for this workspace.";
    return "The AI service had a problem. Please try again.";
  }
  return e instanceof Error && e.message ? e.message : "Research failed. Please try again.";
}

async function ask(model: (typeof MODEL_TIERS)[keyof typeof MODEL_TIERS]["slug"], system: string, user: string): Promise<string> {
  const r = (await generateChatCompletion({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }] })) as {
    choices?: { message?: { content?: string | null } }[];
  };
  return r.choices?.[0]?.message?.content ?? "";
}

export const Route = createFileRoute("/api/research")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return json(401, "Please sign in again.");
        const supabase = userClient(token);
        const { data: u } = await supabase.auth.getUser(token);
        if (!u.user) return json(401, "Your session expired. Please sign in again.");
        let body: { sessionId?: unknown };
        try {
          body = await request.json();
        } catch {
          return json(400, "Invalid request.");
        }
        if (typeof body.sessionId !== "string") return json(400, "Invalid request.");
        const { data: session } = await supabase.from("research_sessions").select("id, question").eq("id", body.sessionId).maybeSingle();
        if (!session) return json(404, "Research not found.");
        const question = session.question;

        const enc = new TextEncoder();
        const out = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (ev: ResearchEvent) => {
              try {
                controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
              } catch {
                /* client gone; keep working so results are saved */
              }
            };
            const save = (patch: Database["public"]["Tables"]["research_sessions"]["Update"]) =>
              supabase.from("research_sessions").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", session.id);
            try {
              await save({ status: "running", error: null });
              send({ type: "status", text: "Breaking the question into parts…" });
              let subs: string[] = [];
              try {
                const raw = extractJson(await ask(MODEL_TIERS.fast.slug, "Split the research question into 3 short, distinct web search queries that together answer it. Reply with a JSON array of strings only.", question));
                if (Array.isArray(raw)) subs = raw.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.slice(0, 200)).slice(0, 4);
              } catch (e) {
                console.error("plan failed", e);
              }
              if (!subs.length) subs = [question.slice(0, 200)];
              send({ type: "subquestions", items: subs });

              const sources: ResearchSource[] = [];
              const pages: WebPage[] = [];
              const seen = new Set<string>();
              let lastErr: unknown = null;
              for (const sq of subs) {
                if (sources.length >= MAX_SOURCES) break;
                send({ type: "status", text: `Searching and reading pages: ${sq}` });
                let found: WebPage[] = [];
                try {
                  found = await searchAndFetch(sq, 4);
                } catch (e) {
                  lastErr = e;
                  if (e instanceof FirecrawlError && e.status !== 500 && e.status !== 502) break;
                  continue;
                }
                for (const p of found) {
                  const key = p.url.replace(/[#?].*$/, "").replace(/\/$/, "");
                  if (seen.has(key) || sources.length >= MAX_SOURCES) continue;
                  seen.add(key);
                  const c = classifySource(p.url, p.metadata);
                  const s: ResearchSource = {
                    n: sources.length + 1, url: p.url, title: p.title, kind: c.kind, reason: c.reason,
                    publishedAt: c.publishedAt, dateReason: c.dateReason,
                    snippet: p.markdown.replace(/\s+/g, " ").slice(0, 300), subQuestion: sq,
                  };
                  sources.push(s);
                  pages.push(p);
                  send({ type: "source", source: s });
                }
              }
              if (!sources.length) {
                throw lastErr ?? new Error("No readable web pages were found for this question, so there's not enough evidence to write a report.");
              }

              send({ type: "status", text: `Writing the report from ${sources.length} pages…` });
              const ctx = sources.map((s, i) => `[${s.n}] ${s.title} (${s.url}) — type: ${s.kind}${s.publishedAt ? `, published ${s.publishedAt}` : ""}\n${pages[i]!.markdown.slice(0, PER_PAGE_CHARS)}`).join("\n\n---\n\n");
              const sys = `You are Destro AI's research writer. Write a clear Markdown report answering the user's question using ONLY the numbered sources provided. Cite claims inline as [n] using only numbers 1-${sources.length}. Never invent sources, URLs or facts. If the sources don't cover something, say so plainly. Start with a short "Summary", then sections, then "Limits of this research". Do not add a bibliography (the app shows sources).`;
              const stream = await streamChatCompletion({
                model: MODEL_TIERS.balanced.slug,
                messages: [{ role: "system", content: sys }, { role: "user", content: `Question: ${question}\n\nSources:\n\n${ctx}` }],
              });
              let report = "";
              for await (const ev of stream) {
                const piece = (ev as { choices?: { delta?: { content?: string | null } }[] }).choices?.[0]?.delta?.content;
                if (piece) {
                  report += piece;
                  send({ type: "report", text: sanitizeCitations(report, sources.length) });
                }
              }
              report = sanitizeCitations(report, sources.length);
              if (!report.trim()) throw new Error("The AI returned an empty report. Please try again.");
              send({ type: "report", text: report });

              send({ type: "status", text: "Checking whether sources disagree…" });
              let disagreements: ReturnType<typeof validateDisagreements> = [];
              try {
                const short = sources.map((s, i) => `[${s.n}] ${s.title}\n${pages[i]!.markdown.slice(0, 2500)}`).join("\n\n---\n\n");
                const raw = extractJson(await ask(MODEL_TIERS.fast.slug,
                  'Find factual claims where these sources clearly contradict each other (different numbers, dates, or conclusions about the same thing). Reply ONLY with JSON: [{"claim":"...","sides":[{"position":"...","sources":[n]}]}]. Each side must cite source numbers that actually state it. If none disagree, reply [].',
                  `Question: ${question}\n\n${short}`));
                disagreements = validateDisagreements(raw, sources.length);
              } catch (e) {
                console.error("disagreement check failed", e);
              }
              send({ type: "disagreements", items: disagreements });

              await save({ status: "done", sub_questions: subs as unknown as NonNullable<Json>, sources: sources as unknown as NonNullable<Json>, disagreements: disagreements as unknown as NonNullable<Json>, report });
              send({ type: "done" });
            } catch (e) {
              console.error("research failed", e);
              const message = aiMessage(e);
              await save({ status: "error", error: message });
              send({ type: "error", message });
            }
            try {
              controller.close();
            } catch {
              /* already closed */
            }
          },
        });
        return new Response(out, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
      },
    },
  },
});
