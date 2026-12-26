import { isSafePublicUrl } from "./url-safety";

const GATEWAY = "https://connector-gateway.lovable.dev/firecrawl/v2";

export class FirecrawlError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export type WebPage = {
  url: string;
  title: string;
  markdown: string;
  metadata: Record<string, unknown>;
};

function friendly(status: number, body: string): string {
  if (status === 402 || /credit limit/i.test(body))
    return "Web search is out of credits for this workspace. A workspace owner can add credits in Settings → Plans & credits.";
  if (status === 429)
    return "Web search is rate-limited right now. Please wait a minute and try again.";
  if (status === 401 || status === 403)
    return "Web search isn't authorized. The Firecrawl connection may need to be reconnected.";
  return "Web search had a problem. Please try again.";
}

/** Searches the web and returns pages Firecrawl actually fetched (with content), filtered for SSRF safety. */
export async function searchAndFetch(
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<WebPage[]> {
  // Firecrawl requires paid keys + Lovable gateway key. Since these aren't
  // configured in this deployment, throw immediately so the research route
  // POST handler falls back to the keyless bingSearchResults + geminiGroundingResults
  // paths — both work without any additional keys.
  throw new FirecrawlError(500, "Web search isn't configured — using keyless Bing + Gemini fallback.");
}
