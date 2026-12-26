import { searchAndFetch, type WebPage } from "./firecrawl.server";
import { isSafePublicUrl } from "./url-safety";
import { geminiModelCandidates, parseGeminiKeys } from "@/lib/gemini.server";

/** Search with Firecrawl first, then bounded snippet-only fallbacks. */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 8000;

export type SearchResult = { url: string; title: string; snippet: string };

function decodeHtmlEntities(text: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
  };
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (body.startsWith("#")) {
      const code = parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return named[body] ?? match;
  });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Reduce a fetched HTML page to readable text for the research writer. */
export function htmlToText(html: string): string {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html;
  const text = stripTags(body);
  const titleText = title ? stripTags(title) : "";
  return (titleText && !text.startsWith(titleText) ? `${titleText}\n\n` : "") + text;
}

/** Decode a Bing `ck/a` redirect href to the real result URL. */
export function decodeBingHref(href: string): string {
  try {
    const url = new URL(href.replace(/&amp;/g, "&"));
    if (!url.hostname.endsWith("bing.com")) return href;
    const u = url.searchParams.get("u");
    if (!u) return href;
    // Bing encodes the target as base64url with a 2-char ("a1") prefix.
    const b64 = u.replace(/^a1/, "").replace(/-/g, "+").replace(/_/g, "/");
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    return decoded.startsWith("http") ? decoded : href;
  } catch {
    return href;
  }
}

/** Parse Bing HTML results (`li.b_algo` blocks) into structured results. Pure — unit tested. */
export function parseBingResults(html: string, limit: number): SearchResult[] {
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  for (const block of html.matchAll(/<li class="b_algo"[\s\S]*?<\/li>/g)) {
    if (results.length >= limit) break;
    const h2 = block[0].match(/<h2[^>]*><a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!h2) continue;
    const url = decodeBingHref(decodeHtmlEntities(h2[1] ?? ""));
    if (!url.startsWith("http") || seen.has(url)) continue;
    seen.add(url);
    const title = stripTags(h2[2] ?? "");
    const snippet = stripTags(block[0].match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? "").slice(0, 400);
    results.push({ url, title: title || url, snippet });
  }
  return results;
}

function resultsToPages(results: SearchResult[]): WebPage[] {
  return results.filter((r) => isSafePublicUrl(r.url) && r.snippet.trim()).map((r) => ({
    url: r.url, title: r.title, markdown: r.snippet,
    metadata: { contentKind: "snippet", retrievedAt: new Date().toISOString() },
  }));
}

/** Gemini grounded search via the `google_search` tool. Throws when quota/config blocks it. */
async function geminiGroundingResults(query: string, limit: number): Promise<SearchResult[]> {
  const keys = parseGeminiKeys().slice(0, 2);
  if (!keys.length) throw new Error("Gemini search is not configured.");
  let lastError: unknown = new Error("Gemini search returned no results.");
  for (const apiKey of keys) {
    for (const model of geminiModelCandidates("fast")) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: `Search the web for: ${query}` }] }],
              tools: [{ google_search: {} }],
              generationConfig: { maxOutputTokens: 512 },
            }),
          },
        );
        if (!res.ok) {
          lastError = new Error(`Gemini search failed (${res.status})`);
          // Quota exhausted for this key — other models share the same pool,
          // so move straight to the next key instead of retrying models.
          if (res.status === 429) break;
          continue;
        }
        const data = (await res.json()) as {
          candidates?: {
            groundingMetadata?: {
              groundingChunks?: { web?: { uri?: string; title?: string } }[];
              groundingSupports?: { segment?: { text?: string }; groundingChunkIndices?: number[] }[];
            };
          }[];
        };
        const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const results: SearchResult[] = [];
        const seen = new Set<string>();
        for (const [index, c] of chunks.entries()) {
          const uri = c.web?.uri;
          if (!uri || seen.has(uri) || results.length >= limit) continue;
          seen.add(uri);
          const snippet = (data.candidates?.[0]?.groundingMetadata?.groundingSupports ?? [])
            .filter((support) => support.groundingChunkIndices?.includes(index))
            .map((support) => support.segment?.text ?? "").join(" ").slice(0, 1500);
          if (snippet) results.push({ url: uri, title: c.web?.title ?? uri, snippet });
        }
        if (results.length) return results;
        lastError = new Error("Gemini search returned no grounded sources.");
      } catch (e) {
        lastError = e;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Gemini search failed.");
}

/** Bing HTML search (no key required). Throws when Bing returns no parseable results. */
export async function bingSearchResults(query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch(
    `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${Math.max(limit, 8)}`,
    {
      headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9" },
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  );
  if (!res.ok) throw new Error(`Bing search failed (${res.status})`);
  const html = await res.text();
  const results = parseBingResults(html, limit);
  if (!results.length) throw new Error("Bing returned no readable results.");
  return results;
}

/** Search for readable evidence, preferring the configured Firecrawl connection. */
export async function webSearchPages(query: string, limit: number, signal?: AbortSignal): Promise<WebPage[]> {
  let primaryError: unknown;
  try {
    return await searchAndFetch(query, limit, signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    primaryError = e;
  }
  let results: SearchResult[];
  try {
    results = await bingSearchResults(query, limit);
  } catch {
    try {
      results = await geminiGroundingResults(query, limit);
    } catch {
      throw primaryError;
    }
  }
  const pages = resultsToPages(results);
  const usable = pages.filter((p) => p.markdown.trim().length > 0);
  if (!usable.length) throw primaryError ?? new Error("No readable web pages were found for this search.");
  return usable;
}
