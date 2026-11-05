import { isSafePublicUrl } from "./url-safety";

const GATEWAY = "https://connector-gateway.lovable.dev/firecrawl/v2";

export class FirecrawlError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type WebPage = { url: string; title: string; markdown: string; metadata: Record<string, unknown> };

function friendly(status: number, body: string): string {
  if (status === 402 || /credit limit/i.test(body)) return "Web search is out of credits for this workspace. A workspace owner can add credits in Settings → Plans & credits.";
  if (status === 429) return "Web search is rate-limited right now. Please wait a minute and try again.";
  if (status === 401 || status === 403) return "Web search isn't authorized. The Firecrawl connection may need to be reconnected.";
  return "Web search had a problem. Please try again.";
}

/** Searches the web and returns pages Firecrawl actually fetched (with content), filtered for SSRF safety. */
export async function searchAndFetch(query: string, limit: number, signal?: AbortSignal): Promise<WebPage[]> {
  const lk = process.env["LOVABLE_API_KEY"];
  const fk = process.env["FIRECRAWL_API_KEY"];
  if (!lk || !fk) throw new FirecrawlError(500, "Web search isn't configured.");
  const res = await fetch(`${GATEWAY}/search`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${lk}`, "x-connection-api-key": fk },
    body: JSON.stringify({ query: query.slice(0, 400), limit, scrapeOptions: { formats: ["markdown"], onlyMainContent: true } }),
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`firecrawl search failed [${res.status}]: ${body.slice(0, 500)}`);
    throw new FirecrawlError(res.status, friendly(res.status, body));
  }
  const json = (await res.json()) as { data?: unknown };
  const list = (Array.isArray(json.data) ? json.data : (json.data as { web?: unknown[] } | undefined)?.web) ?? [];
  const pages: WebPage[] = [];
  for (const r of list as Record<string, unknown>[]) {
    const url = typeof r['url'] === "string" ? r['url'] : "";
    const markdown = typeof r['markdown'] === "string" ? r['markdown'] : "";
    const meta = (r['metadata'] as Record<string, unknown>) ?? {};
    const status = Number(meta['statusCode'] ?? 200);
    // Only pages whose content was really fetched count as sources.
    if (!url || !isSafePublicUrl(url) || markdown.trim().length < 200 || status >= 400) continue;
    pages.push({ url, title: String(r['title'] ?? meta['title'] ?? url).slice(0, 200), markdown, metadata: meta });
  }
  return pages;
}
