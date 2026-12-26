import type { ChatMessage } from "./chat-request";
import { extractEmbeddedImages, IMAGE_BLOCK } from "./attachments";

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };
type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };

/**
 * Convert chat messages to Gemini `contents`, splitting embedded image
 * payloads (destro:image blocks) into real inlineData parts for vision.
 * System text is returned separately for `systemInstruction`.
 */
export function toGeminiContents(messages: ChatMessage[]): {
  system?: string;
  contents: GeminiContent[];
} {
  const system = messages.find((m) => m.role === "system")?.content;
  const contents: GeminiContent[] = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    const role = m.role === "assistant" ? "model" : "user";
    if (role !== "user") {
      contents.push({ role, parts: [{ text: m.content }] });
      continue;
    }
    const images = extractEmbeddedImages(m.content);
    if (!images.length) {
      contents.push({ role, parts: [{ text: m.content }] });
      continue;
    }
    const parts: GeminiPart[] = [];
    const text = m.content.replace(IMAGE_BLOCK, "").trim();
    if (text) parts.push({ text });
    for (const img of images) {
      parts.push({ inlineData: { mimeType: img.mime, data: img.data } });
    }
    contents.push({ role, parts });
  }
  return system !== undefined ? { system, contents } : { contents };
}

/**
 * Collect Gemini keys from the server environment, in priority order:
 * GEMINI_API_KEY (comma-separated) → GEMINI_API_KEY_1..10 → legacy VITE_GEMINI_KEY* names.
 * The env source is a parameter so callers/tests can pass a plain object;
 * it defaults to process.env and is read per call.
 */
export function parseGeminiKeys(env: Record<string, string | undefined> = process.env): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string | undefined) => {
    if (!raw) return;
    for (const part of raw.split(",")) {
      const key = part.trim();
      if (key && !seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
  };
  push(env["GEMINI_API_KEY"]);
  push(env["VITE_GEMINI_KEY"]);
  for (let i = 1; i <= 10; i++) {
    push(env[`GEMINI_API_KEY_${i}`]);
    push(env[`VITE_GEMINI_KEY_${i}`]);
  }
  return out;
}

/**
 * Current Gemini models per tier. Older models (e.g. gemini-2.5-flash) are
 * retired for new API keys and return 404, so these must track what Google
 * currently serves. Verified against the live API: both stream fine.
 */
const GEMINI_TIER_MODELS: Record<string, string> = {
  fast: "gemini-3.1-flash-lite",
  balanced: "gemini-3.5-flash-lite",
  deep: "gemini-3.5-flash-lite",
};
const GEMINI_FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

/** Ordered model candidates for a tier (GEMINI_MODEL env pin wins for all tiers). */
export function geminiModelCandidates(tier = "balanced"): string[] {
  const override = process.env["GEMINI_MODEL"]?.trim();
  return [
    ...new Set([
      override || GEMINI_TIER_MODELS[tier] || "gemini-3.5-flash-lite",
      ...GEMINI_FALLBACK_MODELS,
    ]),
  ];
}

/**
 * One-shot (non-streaming) Gemini completion with the same key/model
 * failover as geminiPieces. Returns the full reply text.
 */
export async function geminiText(
  keys: string[],
  messages: ChatMessage[],
  opts: { tier?: string; signal?: AbortSignal } = {},
): Promise<string> {
  const { system, contents } = toGeminiContents(messages);
  const candidates = geminiModelCandidates(opts.tier ?? "balanced");
  let lastError: unknown;
  for (const apiKey of keys) {
    let nextKey = false;
    for (const model of candidates) {
      if (nextKey) break;
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            ...(opts.signal ? { signal: opts.signal } : {}),
            body: JSON.stringify({
              ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
              contents,
              generationConfig: { temperature: 0.7, topP: 1, topK: 40, maxOutputTokens: 8192 },
            }),
          },
        );
        if (!res.ok) {
          lastError = new Error(`Gemini request failed (${res.status})`);
          if (res.status !== 404) nextKey = true;
          continue;
        }
        const data = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
        if (text) return text;
        lastError = new Error("Gemini returned an empty reply");
      } catch (e) {
        if (opts.signal?.aborted) throw e;
        lastError = e;
        nextKey = true;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All Gemini keys failed");
}

/**
 * Stream a reply from Google AI Studio (Gemini) using SSE framing
 * (`alt=sse`): each event is a `data: {...}` line whose
 * candidates[0].content.parts[].text holds the next piece.
 * Keys are tried in order; a 404 (retired model) falls through to the next
 * candidate model on the same key. Once a key has yielded text it is
 * committed to — a mid-stream failure surfaces as an error instead of
 * silently restarting. Set GEMINI_MODEL to pin a single model for all tiers.
 */
export async function* geminiPieces(
  keys: string[],
  messages: ChatMessage[],
  signal: AbortSignal,
  tier = "balanced",
): AsyncGenerator<string> {
  const { system, contents } = toGeminiContents(messages);
  const candidates = geminiModelCandidates(tier);

  let lastError: unknown;
  for (const apiKey of keys) {
    let yielded = false;
    let nextKey = false;
    for (const model of candidates) {
      if (yielded || nextKey) break;
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            signal,
            body: JSON.stringify({
              ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
              contents,
              generationConfig: { temperature: 0.7, topP: 1, topK: 40, maxOutputTokens: 8192 },
            }),
          },
        );
        if (!res.ok || !res.body) {
          lastError = new Error(`Gemini request failed (${res.status})`);
          // A 404 means this model is retired/unavailable for the key — try the
          // next candidate model. Anything else is a key/auth/quota problem.
          if (res.status !== 404) nextKey = true;
          continue;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const json = trimmed.slice(5).trim();
            if (!json || json === "[DONE]") continue;
            try {
              const data = JSON.parse(json) as {
                candidates?: { content?: { parts?: { text?: string }[] } }[];
              };
              for (const part of data.candidates?.[0]?.content?.parts ?? []) {
                if (part.text) {
                  yielded = true;
                  yield part.text;
                }
              }
            } catch {
              // SSE frames arrive whole per line; a partial frame retries on the next read.
            }
          }
        }
        if (yielded) return;
        lastError = new Error("Gemini returned an empty reply");
      } catch (e) {
        if (yielded || signal.aborted) throw e;
        lastError = e;
        nextKey = true;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All Gemini keys failed");
}
