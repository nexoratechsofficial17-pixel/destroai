export const MODEL_TIERS = {
  fast: { label: "Fast", slug: "google/gemini-3.1-flash-lite", hint: "Quick answers" },
  balanced: { label: "Balanced", slug: "openai/gpt-6-astra", hint: "Best for most tasks" },
  deep: { label: "Deep", slug: "openai/gpt-6.1-sol", hint: "Hard reasoning" },
} as const;

export type ModelTier = keyof typeof MODEL_TIERS;

export function isModelTier(v: unknown): v is ModelTier {
  return typeof v === "string" && v in MODEL_TIERS;
}

/**
 * Per-message character cap for the text portion (image payloads excluded).
 * Raised from 32k so extracted document text fits in a single message;
 * history context is separately bounded in the chat route.
 */
export const MAX_MESSAGE_CHARS = 200_000;
