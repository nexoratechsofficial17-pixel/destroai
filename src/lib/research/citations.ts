/** Removes [n] citations that don't refer to a fetched source (1..count). Supports [1, 3] lists. */
export function sanitizeCitations(text: string, count: number): string {
  return text.replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (_all, inner: string) => {
    const ok = inner
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= count);
    return ok.length ? `[${[...new Set(ok)].join(", ")}]` : "";
  });
}

export type Disagreement = { claim: string; sides: { position: string; sources: number[] }[] };

/** Keeps only disagreements with at least two sides that each cite a real source. */
export function validateDisagreements(raw: unknown, count: number): Disagreement[] {
  if (!Array.isArray(raw)) return [];
  const out: Disagreement[] = [];
  for (const d of raw.slice(0, 6)) {
    if (!d || typeof d !== "object") continue;
    const claim = (d as { claim?: unknown }).claim;
    const sides = (d as { sides?: unknown }).sides;
    if (typeof claim !== "string" || !Array.isArray(sides)) continue;
    const clean = sides
      .map((s) => ({
        position: typeof s?.position === "string" ? s.position.slice(0, 400) : "",
        sources: Array.isArray(s?.sources)
          ? [
              ...new Set(
                (s.sources as unknown[])
                  .map(Number)
                  .filter((n) => Number.isInteger(n) && n >= 1 && n <= count),
              ),
            ]
          : [],
      }))
      .filter((s) => s.position && s.sources.length);
    if (clean.length >= 2) out.push({ claim: claim.slice(0, 300), sides: clean });
  }
  return out;
}

/** Pulls the first JSON value out of a model reply (handles ```json fences). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text) ?? "";
  const start = body.search(/[[{]/);
  if (start < 0) return null;
  for (let end = body.length; end > start; end--) {
    try {
      return JSON.parse(body.slice(start, end));
    } catch {
      /* shrink */
    }
  }
  return null;
}
