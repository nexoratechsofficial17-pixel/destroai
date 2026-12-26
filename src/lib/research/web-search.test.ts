import { describe, expect, it } from "vitest";
import { decodeBingHref, htmlToText, parseBingResults } from "./web-search.server";

function bingHref(target: string): string {
  const b64 = Buffer.from(target, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `https://www.bing.com/ck/a?!&&p=abc&u=a1${b64}&ntb=1`;
}

describe("decodeBingHref", () => {
  it("decodes the u= base64url redirect target", () => {
    expect(decodeBingHref(bingHref("https://example.com/news/story?id=7"))).toBe(
      "https://example.com/news/story?id=7",
    );
  });

  it("leaves plain and foreign URLs untouched", () => {
    expect(decodeBingHref("https://example.com/direct")).toBe("https://example.com/direct");
    expect(decodeBingHref("not a url")).toBe("not a url");
  });
});

describe("parseBingResults", () => {
  const html = `
    <ol id="b_results">
      <li class="b_algo" data-id="1">
        <h2 class=""><a href="${bingHref("https://news.example.com/ai-story")}" h="ID=1">Latest <strong>AI</strong> news &amp; updates</a></h2>
        <div class="b_caption"><p>Models keep getting faster &amp; cheaper this week.</p></div>
      </li>
      <li class="b_algo" data-id="2">
        <h2 class=""><a href="${bingHref("https://blog.example.org/release")}" h="ID=2">Product release notes</a></h2>
        <div class="b_caption"><p>Version 2 is out now.</p></div>
      </li>
    </ol>`;

  it("extracts title, decoded URL and snippet per result", () => {
    const results = parseBingResults(html, 8);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      url: "https://news.example.com/ai-story",
      title: "Latest AI news & updates",
      snippet: "Models keep getting faster & cheaper this week.",
    });
    expect(results[1]!.url).toBe("https://blog.example.org/release");
  });

  it("respects the limit and returns [] for captcha pages", () => {
    expect(parseBingResults(html, 1)).toHaveLength(1);
    expect(parseBingResults("<html><body>Please solve the challenge</body></html>", 8)).toEqual([]);
  });
});

describe("htmlToText", () => {
  it("strips scripts/styles/tags and keeps the title first", () => {
    const html = `<html><head><title>Big Story</title><style>x{}</style></head>
      <body><nav>Menu junk</nav><script>evil()</script><article><p>Hello &amp; welcome.</p><p>Second para.</p></article></body></html>`;
    const text = htmlToText(html);
    expect(text.startsWith("Big Story")).toBe(true);
    expect(text).toContain("Hello & welcome.");
    expect(text).toContain("Second para.");
    expect(text).not.toContain("evil()");
  });
});
