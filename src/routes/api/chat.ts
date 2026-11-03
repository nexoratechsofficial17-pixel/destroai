import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { streamChatCompletion, generateChatCompletion, GatewayError } from "@lovable.dev/ai-gateway";
import type { Database } from "@/integrations/supabase/types";
import { MODEL_TIERS, isModelTier, MAX_MESSAGE_CHARS } from "@/lib/models";

type Body = {
  conversationId: string;
  content?: string;
  mode: "send" | "regenerate";
  model: string;
};

const SYSTEM = `You are Destro AI, an assistant built by Nexora Techs Dev. Always identify yourself as Destro AI by Nexora Techs Dev if asked who you are. Be direct, accurate and helpful. Use Markdown (headings, lists, tables, fenced code blocks with language tags) when it improves clarity. If you don't know something, say so instead of guessing.`;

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
    if (e.httpStatus === 429) return "Destro AI is busy right now. Please wait a moment and try again.";
    if (e.httpStatus === 402) return "AI credits are used up for this workspace. Please add credits and try again.";
    return "The AI service had a problem answering. Please try again.";
  }
  return "Something went wrong while generating a reply.";
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return json(401, "Please sign in again.");
        const supabase = userClient(token);
        const { data: userData, error: userErr } = await supabase.auth.getUser(token);
        if (userErr || !userData.user) return json(401, "Your session expired. Please sign in again.");
        const userId = userData.user.id;

        let body: Body;
        try {
          body = (await request.json()) as Body;
        } catch {
          return json(400, "Invalid request.");
        }
        if (typeof body.conversationId !== "string" || !isModelTier(body.model)) return json(400, "Invalid request.");
        const tier = body.model;

        const { data: convo } = await supabase
          .from("conversations")
          .select("id, title")
          .eq("id", body.conversationId)
          .maybeSingle();
        if (!convo) return json(404, "Conversation not found.");

        const [{ data: profile }] = await Promise.all([
          supabase.from("profiles").select("display_name, custom_instructions").eq("id", userId).maybeSingle(),
        ]);

        if (body.mode === "send") {
          const content = (body.content ?? "").trim();
          if (!content) return json(400, "Message is empty.");
          if (content.length > MAX_MESSAGE_CHARS) return json(413, `Message is too long (max ${MAX_MESSAGE_CHARS} characters).`);
          const { error } = await supabase
            .from("messages")
            .insert({ conversation_id: convo.id, user_id: userId, role: "user", content });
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
          if (last?.role === "assistant") await supabase.from("messages").delete().eq("id", last.id);
        }

        const { data: history, error: histErr } = await supabase
          .from("messages")
          .select("role, content")
          .eq("conversation_id", convo.id)
          .order("created_at", { ascending: true });
        if (histErr || !history?.length) return json(500, "Couldn't load the conversation.");

        // Keep context bounded: newest messages up to ~120k chars.
        const trimmed: typeof history = [];
        let budget = 120000;
        for (let i = history.length - 1; i >= 0; i--) {
          const h = history[i]!;
          budget -= h.content.length;
          if (budget < 0 && trimmed.length) break;
          trimmed.unshift(h);
        }

        let system = SYSTEM;
        if (profile?.display_name) system += `\nThe user's name is ${profile.display_name}.`;
        if (profile?.custom_instructions?.trim())
          system += `\n\nThe user's custom instructions (follow them unless unsafe):\n${profile.custom_instructions.slice(0, 4000)}`;

        const messages = [
          { role: "system" as const, content: system },
          ...trimmed.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
        ];

        let stream;
        try {
          stream = await streamChatCompletion(
            { model: MODEL_TIERS[tier].slug, messages },
            { signal: request.signal },
          );
        } catch (e) {
          console.error("chat start failed", e);
          return json(502, gatewayMessage(e));
        }

        const encoder = new TextEncoder();
        const needsTitle = convo.title === "New chat";
        const firstUser = trimmed.find((m) => m.role === "user")?.content ?? "";

        const out = new ReadableStream<Uint8Array>({
          async start(controller) {
            let full = "";
            let failed = false;
            try {
              for await (const ev of stream) {
                const chunk = ev as { choices?: { delta?: { content?: string | null } }[] };
                const piece = chunk.choices?.[0]?.delta?.content;
                if (piece) {
                  full += piece;
                  controller.enqueue(encoder.encode(piece));
                }
              }
            } catch (e) {
              if (!request.signal.aborted) {
                failed = true;
                console.error("chat stream failed", e);
                controller.enqueue(encoder.encode(`\n\n\u0000ERR:${gatewayMessage(e)}`));
              }
            }
            if (full.trim()) {
              const { error } = await supabase.from("messages").insert({
                conversation_id: convo.id,
                user_id: userId,
                role: "assistant",
                content: full,
                tokens: Math.ceil((full.length + messages.reduce((n, m) => n + m.content.length, 0)) / 4),
              });
              if (error) console.error("save assistant failed", error);
            }
            let title: string | undefined;
            if (needsTitle && !failed && firstUser) {
              try {
                const res = await generateChatCompletion({
                  model: MODEL_TIERS.fast.slug,
                  messages: [
                    { role: "system", content: "Write a 2-6 word title for this chat. Reply with the title only, no quotes or punctuation at the end." },
                    { role: "user", content: firstUser.slice(0, 2000) },
                  ],
                });
                const r = res as { choices?: { message?: { content?: string | null } }[] };
                title = r.choices?.[0]?.message?.content?.trim().replace(/^["']|["']$/g, "").slice(0, 80);
              } catch (e) {
                console.error("title failed", e);
              }
              if (!title) title = firstUser.slice(0, 50);
            }
            await supabase
              .from("conversations")
              .update({ updated_at: new Date().toISOString(), model: tier, ...(title ? { title } : {}) })
              .eq("id", convo.id);
            controller.close();
          },
        });

        return new Response(out, {
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache" },
        });
      },
    },
  },
});
