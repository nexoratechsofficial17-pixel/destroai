import { afterEach, describe, expect, it, vi } from "vitest";
import { FirecrawlError, searchAndFetch } from "./firecrawl.server";
import { formatSearchSources } from "./chat-sources";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Firecrawl search", () => {
  it("uses the Lovable gateway and maps readable results", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test");
    vi.stubEnv("FIRECRAWL_API_KEY", "");
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      success: true, data: [{ url: "https://example.com/article", title: "Article", markdown: "Evidence" }]
    }));
    vi.stubGlobal("fetch", fetchMock);
    const pages = await searchAndFetch("query", 3);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://connector-gateway.lovable.dev/firecrawl/v2/search");
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body)).toMatchObject({ query: "query", limit: 3 });
    expect(pages[0]).toMatchObject({ title: "Article", markdown: "Evidence", metadata: { contentKind: "page" } });
  });

  it("supports the direct Firecrawl API when Lovable is absent", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "");
    vi.stubEnv("FIRECRAWL_API_KEY", "test");
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      success: true, data: [{ url: "https://example.com/", description: "Snippet" }]
    }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await searchAndFetch("query", 1)).toMatchObject([{ markdown: "Snippet", metadata: { contentKind: "snippet" } }]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.firecrawl.dev/v2/search");
  });

  it("reports provider failures and missing configuration", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 429 })));
    await expect(searchAndFetch("query", 1)).rejects.toMatchObject({ status: 429 });
    vi.stubEnv("LOVABLE_API_KEY", "");
    vi.stubEnv("FIRECRAWL_API_KEY", "");
    await expect(searchAndFetch("query", 1)).rejects.toBeInstanceOf(FirecrawlError);
  });
});

describe("source links", () => {
  it("formats numbered source links", () => {
    expect(formatSearchSources([{ title: "Article", url: "https://example.com/" }]))
      .toContain("1. [Article](https://example.com/)");
  });
});
