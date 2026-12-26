import { isSafePublicUrl } from "./url-safety";

const GATEWAY = "https://connector-gateway.lovable.dev/firecrawl/v2";
const DIRECT = "https://api.firecrawl.dev/v2";

export class FirecrawlError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type WebPage = {
  url: string;
  title: string;
  markdown: string;
  metadata: Record<string, unknown>;
};

function friendly(status: number): string {
  if (status === 402) return "Web search is out of credits. Check the Firecrawl or Lovable workspace plan.";
  if (status === 429) return "Web search is rate-limited. Please try again shortly.";
  if (status === 401 || status === 403) return "Firecrawl is not authorized. Check the linked Lovable connection or API key.";
  return "Firecrawl search is temporarily unavailable.";
}

type FirecrawlItem = {
  url?: string;
  title?: string;
  description?: string;
  markdown?: string;
  metadata?: Record<string, unknown>;
};

export async function searchAndFetch(query: string, limit: number, signal?: AbortSignal): Promise<WebPage[]> {
  const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
  const firecrawlKey = process.env["FIRECRAWL_API_KEY"]?.trim();
  if (!lovableKey && !firecrawlKey) {
    throw new FirecrawlError(503, "Firecrawl is not configured. Link the Lovable Firecrawl app connector or set FIRECRAWL_API_KEY.");
  }
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (lovableKey) {
    headers["authorization"] = `Bearer ${lovableKey}`;
    if (firecrawlKey) headers["x-connection-api-key"] = firecrawlKey;
  } else {
    headers["authorization"] = `Bearer ${firecrawlKey}`;
  }
  const timeout = AbortSignal.timeout(30000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(`${lovableKey ? GATEWAY : DIRECT}/search`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        query: query.slice(0, 2000),
        limit: Math.max(1, Math.min(10, Math.floor(limit))),
        scrapeOptions: { formats: ["markdown"] },
      }),
      signal: combined,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new FirecrawlError(502, friendly(502));
  }
  if (!response.ok) throw new FirecrawlError(response.status, friendly(response.status));
  const data = await response.json().catch(() => null) as {
    success?: boolean;
    data?: FirecrawlItem[] | { web?: FirecrawlItem[] };
  } | null;
  if (!data || data.success === false) throw new FirecrawlError(502, friendly(502));
  const items = Array.isArray(data.data) ? data.data : data.data?.web ?? [];
  const seen = new Set<string>();
  const pages: WebPage[] = [];
  for (const item of items) {
    const meta = item.metadata ?? {};
    const url = item.url ?? (typeof meta["sourceURL"] === "string" ? meta["sourceURL"] : "");
    const markdown = (item.markdown ?? item.description ?? "").trim();
    if (!isSafePublicUrl(url) || !markdown || seen.has(url)) continue;
    seen.add(url);
    pages.push({
      url,
      title: (item.title ?? (typeof meta["title"] === "string" ? meta["title"] : url)).trim() || url,
      markdown: markdown.slice(0, 12000),
      metadata: { ...meta, contentKind: item.markdown?.trim() ? "page" : "snippet", retrievedAt: new Date().toISOString() },
    });
    if (pages.length >= limit) break;
  }
  if (!pages.length) throw new FirecrawlError(502, "Firecrawl returned no readable search results.");
  return pages;
}
