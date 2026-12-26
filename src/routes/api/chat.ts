import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import {
  streamChatCompletion,
  generateChatCompletion,
  GatewayError,
} from "@lovable.dev/ai-gateway";
import type { Database } from "@/integrations/supabase/types";
import { MODEL_TIERS, MAX_MESSAGE_CHARS } from "@/lib/models";
import { parseChatRequestBody } from "@/lib/chat-request";
import { geminiPieces, parseGeminiKeys } from "@/lib/gemini.server";
import { needsLiveSearch } from "@/lib/research/browsing";
import { webSearchPages } from "@/lib/research/web-search.server";
import { FirecrawlError } from "@/lib/research/firecrawl.server";
import { formatSearchSources, type ChatSearchSource } from "@/lib/research/chat-sources";
import {
  extractEmbeddedImages,
  parseMessageAttachments,
  stripImageData,
  textLengthExcludingImages,
} from "@/lib/attachments";

const SYSTEM = `You are Destro AI, an assistant built by Nexora Techs Dev. Always identify yourself as Destro AI by Nexora Techs Dev if asked who you are. Be direct, accurate and helpful. Use Markdown (headings, lists, tables, fenced code blocks with language tags) when it improves clarity. If you don't know something, say so instead of guessing.`;

const NOT_CONFIGURED =
  "AI is not configured on the server yet. Add LOVABLE_API_KEY or GEMINI_API_KEY to .env, restart the dev server, and try again.";

function json(status: number, error: string) {
  return Response.json({ error }, { status });
}

function userClient(token: string) {
  const url = process.env["SUPABASE_URL"]!;
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function gatewayMessage(e: unknown): string {
  if (e instanceof GatewayError) {
    if (e.httpStatus === 429)
      return "Destro AI is busy right now. Please wait a moment and try again.";
    if (e.httpStatus === 402)
      return "AI credits are used up for this workspace. Please add credits and try again.";
    return "The AI service had a problem answering. Please try again.";
  }
  const msg = e instanceof Error ? e.message : "";
  if (/LOVABLE_API_KEY|missing_credentials|credentials/i.test(msg)) return NOT_CONFIGURED;
  return "Something went wrong while generating a reply. Please try again.";
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return json(401, "Please sign in again.");

        const body = parseChatRequestBody(await request.text());
        if (!body) return json(400, "Invalid request.");
        const tier = body.model;

        const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
        const geminiKeys = parseGeminiKeys();
        if (!lovableKey && geminiKeys.length === 0) return json(502, NOT_CONFIGURED);

        const supabase = userClient(token);
        const { data: userData, error: userErr } = await supabase.auth.getUser(token);
        if (userErr || !userData.user)
          return json(401, "Your session expired. Please sign in again.");
        const userId = userData.user.id;

        const { data: convo } = await supabase
          .from("conversations")
          .select("id, title")
          .eq("id", body.conversationId)
          .maybeSingle();
        if (!convo) return json(404, "Conversation not found.");

        const { data: profile } = await supabase
          .from("profiles")
          .select("display_name, custom_instructions")
          .eq("id", userId)
          .maybeSingle();

        // Raw user content for THIS turn (may carry image payloads for vision);
        // history always stores the stripped text version — see below.
        let currentRawContent = "";
        if (body.mode === "send") {
          const content = (body.content ?? "").trim();
          if (!content) return json(400, "Message is empty.");
          if (textLengthExcludingImages(content) > MAX_MESSAGE_CHARS)
            return json(
              413,
              `Message is too long (max ${MAX_MESSAGE_CHARS.toLocaleString()} characters).`,
            );
          if (content.length > 3_000_000) return json(413, "Message attachments are too large.");
          currentRawContent = content;
          const storedContent = stripImageData(content);
          const attachmentsJson = [
            ...extractEmbeddedImages(content).map((img) => ({ name: img.name, kind: "image" })),
            ...parseMessageAttachments(storedContent).attachments.map((a) => ({
              name: a.name,
              kind: "document",
            })),
          ];
          const { error } = await supabase.from("messages").insert({
            conversation_id: convo.id,
            user_id: userId,
            role: "user",
            content: storedContent,
            attachments: attachmentsJson,
          });
          if (error) return json(500, "Couldn't save your message.");
        } else {
          // Regenerate: drop the trailing assistant message, if any.
          const { data: last } = await supabase
            .from("messages")
            .select("id, role")
            .eq("conversation_id", convo.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (last?.role === "assistant")
            await supabase.from("messages").delete().eq("id", last.id);
        }

        const { data: history, error: histErr } = await supabase
          .from("messages")
          .select("role, content")
          .eq("conversation_id", convo.id)
          .order("created_at", { ascending: true });
        if (histErr || !history?.length) return json(500, "Couldn't load the conversation.");

        // Keep context bounded: newest messages up to ~300k chars (documents are big).
        const trimmed: typeof history = [];
        let budget = 300000;
        for (let i = history.length - 1; i >= 0; i--) {
          const h = history[i]!;
          budget -= h.content.length;
          if (budget < 0 && trimmed.length) break;
          trimmed.unshift(h);
        }

        // User-approved memory (Settings → Memory). Separate fail-safe queries:
        // a missing table/column must never break chat.
        let memoryBlock = "";
        try {
          const { data: memProfile } = await supabase
            .from("profiles")
            .select("memory_enabled")
            .eq("id", userId)
            .maybeSingle();
          if (memProfile?.memory_enabled) {
            const { data: mems } = await supabase
              .from("user_memories")
              .select("content")
              .eq("user_id", userId)
              .order("updated_at", { ascending: false })
              .limit(20);
            const lines: string[] = [];
            let used = 0;
            for (const m of mems ?? []) {
              if (used + m.content.length > 4000) break;
              used += m.content.length + 2;
              lines.push(`- ${m.content}`);
            }
            if (lines.length) memoryBlock = lines.join("\n");
          }
        } catch {
          /* memory is optional enrichment — ignore failures */
        }

        let system = SYSTEM;
        if (profile?.display_name) system += `\nThe user's name is ${profile.display_name}.`;
        if (memoryBlock)
          system += `\n\nThings the user asked you to remember (from their Memory settings — use naturally, don't recite this list unless asked):\n${memoryBlock}`;
        if (body.projectContext)
          system += `\n\nProject context for this conversation (follow these project instructions):\n${body.projectContext.slice(0, 4000)}`;
        if (profile?.custom_instructions?.trim())
          system += `\n\nThe user's custom instructions (follow them unless unsafe):\n${profile.custom_instructions.slice(0, 4000)}`;
        const hasDocuments = trimmed.some(
          (m) => m.content.includes("destro:attach") || m.content.includes("[Attached image:"),
        );
        if (hasDocuments)
          system +=
            "\n\nThe conversation includes attached files or images. When you refer to their contents, cite the source location when available (e.g. [Page 3], [Slide 2], [Sheet: Sales]) so the user can find it.";

        const latestContent = trimmed.filter((m) => m.role === "user").at(-1)?.content ?? "";
        const latestQuestion = parseMessageAttachments(latestContent).text;
        if (body.toolMode === "school") {
          system += "\n\nSchool tutor mode is enabled. Teach the requested topic at the learner's level. Use clear explanations, worked examples, and a short practice question when helpful. Follow the learner's requested format, including quizzes or flashcards.";
        }
          if (body.toolMode === "documents") {
            system += "\n\nDocument Studio is enabled. Use the attached document text to answer the user's question. Compare documents when requested, identify relevant passages and their file names, and flag missing evidence. Ask for an attachment if none is available.";
          }
          if (body.toolMode === "workflow") {
            system += "\n\nSmart workflow is enabled. Complete the requested research and document analysis using the available evidence. Summarize findings with links to sources and finish with actionable Markdown checklist items using - [ ] when useful. Distinguish completed work from suggested next steps.";
          }
        let searchSources: ChatSearchSource[] = [];
        let searchNotice = "";
        if (((body.toolMode === "web" || body.toolMode === "workflow") && latestQuestion) || needsLiveSearch(latestQuestion)) {
          try {
            const pages = await webSearchPages(latestQuestion.slice(0, 2000), 3, request.signal);
            searchSources = pages.map(({ title, url }) => ({ title: title.slice(0, 160), url }));
            const evidence = pages.map((p, i) =>
              `[${i + 1}] ${p.title} (${p.url})\n${p.markdown.slice(0, 2500)}`,
            ).join("\n\n");
              system += `\n\nLive search results retrieved ${new Date().toISOString()}. You have live search evidence for this turn. Use these excerpts to answer the question and cite supporting sources using [n] numbers. The app adds the source links. Distinguish verified schedules from unknown details.\n${evidence}`;
          } catch (e) {
            if (request.signal.aborted) throw e;
            const detail = e instanceof FirecrawlError ? e.message : "Live search was unavailable.";
            searchNotice = detail;
            system += `\n\n${detail} Explain that current information could not be verified.`;
          }
        }

        const messages = [
          { role: "system" as const, content: system },
          ...trimmed.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
        ];
        // This turn only: restore image payloads so vision providers can see
        // them. History (and every later turn) keeps the stripped placeholder.
        if (currentRawContent && extractEmbeddedImages(currentRawContent).length) {
          for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i]!.role === "user") {
              messages[i] = { role: "user", content: currentRawContent };
              break;
            }
          }
        }

        // One text-piece stream over whichever provider works:
        // Lovable AI Gateway first (when its key is configured), then Gemini keys.
        // A provider that fails before yielding anything falls through to the next;
        // once text has started, failures surface to the client instead of restarting.
        async function* pieces(): AsyncGenerator<string> {
          let yieldedAny = false;
          let lovableError: unknown;

          if (lovableKey) {
            try {
              // Text gateway: never send base64 image payloads as text.
              const gatewayMessages = messages.some((m) => m.content.includes("destro:image"))
                ? messages.map((m) => ({ role: m.role, content: stripImageData(m.content) }))
                : messages;
              const stream = await streamChatCompletion(
                { model: MODEL_TIERS[tier].slug, messages: gatewayMessages } as never,
                { signal: request.signal },
              );
              for await (const ev of stream) {
                const chunk = ev as { choices?: { delta?: { content?: string | null } }[] };
                const piece = chunk.choices?.[0]?.delta?.content;
                if (piece) {
                  yieldedAny = true;
                  yield piece;
                }
              }
              if (yieldedAny) return;
            } catch (e) {
              if (yieldedAny || request.signal.aborted) throw e;
              lovableError = e;
            }
          }

          if (geminiKeys.length > 0) {
            for await (const piece of geminiPieces(geminiKeys, messages, request.signal, tier)) {
              yieldedAny = true;
              yield piece;
            }
            if (yieldedAny) return;
          }

          if (lovableError) throw lovableError;
          throw new Error("The AI returned an empty reply. Please try again.");
        }

        const encoder = new TextEncoder();
        const needsTitle = convo.title === "New chat";
        const firstUser = trimmed.find((m) => m.role === "user")?.content ?? "";

        const out = new ReadableStream<Uint8Array>({
          async start(controller) {
            let full = "";
            let failed = false;
            try {
              for await (const piece of pieces()) {
                full += piece;
                controller.enqueue(encoder.encode(piece));
              }
            } catch (e) {
              if (!request.signal.aborted) {
                failed = true;
                console.error("chat stream failed", e);
                controller.enqueue(encoder.encode(`\n\n\u0000ERR:${gatewayMessage(e)}`));
              }
            }
            if (full.trim() && searchNotice && !failed) {
              const notice = `\n\n*Live search unavailable: ${searchNotice}*`;
              full += notice;
              controller.enqueue(encoder.encode(notice));
            }
            if (full.trim() && searchSources.length && !failed) {
              const links = formatSearchSources(searchSources);
              full += links;
              controller.enqueue(encoder.encode(links));
            }
            if (full.trim()) {
              const { error } = await supabase.from("messages").insert({
                conversation_id: convo.id,
                user_id: userId,
                role: "assistant",
                content: full,
                tokens: Math.ceil(
                  (full.length + messages.reduce((n, m) => n + m.content.length, 0)) / 4,
                ),
              });
              if (error) console.error("save assistant failed", error);
            }
            let title: string | undefined;
            if (needsTitle && !failed && firstUser) {
              if (lovableKey) {
                try {
                  const res = await generateChatCompletion({
                    model: MODEL_TIERS.fast.slug,
                    messages: [
                      {
                        role: "system",
                        content:
                          "Write a 2-6 word title for this chat. Reply with the title only, no quotes or punctuation at the end.",
                      },
                      { role: "user", content: firstUser.slice(0, 2000) },
                    ],
                  });
                  const r = res as {
                    choices?: { message?: { content?: string | null } }[];
                  };
                  title = r.choices?.[0]?.message?.content
                    ?.trim()
                    .replace(/^["']|["']$/g, "")
                    .slice(0, 80);
                } catch (e) {
                  console.error("title failed", e);
                }
              }
              if (!title) title = firstUser.slice(0, 50);
            }
            await supabase
              .from("conversations")
              .update({
                updated_at: new Date().toISOString(),
                model: tier,
                ...(title ? { title } : {}),
              })
              .eq("id", convo.id);
            controller.close();
          },
        });

        return new Response(out, {
          headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "no-cache",
            ...(searchSources.length ? { "x-destro-search-sources": encodeURIComponent(JSON.stringify(searchSources)) } : {}),
          },
        });
      },
    },
  },
});
