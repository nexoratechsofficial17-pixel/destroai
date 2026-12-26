import { describe, expect, it } from "vitest";
import { isSafePublicUrl } from "./url-safety";
import { classifySource, detectDate } from "./source-trust";
import { sanitizeCitations, validateDisagreements, extractJson } from "./citations";

describe("isSafePublicUrl", () => {
  it("allows public https pages", () =>
    expect(isSafePublicUrl("https://www.who.int/news")).toBe(true));
  it.each([
    "http://localhost/x",
    "http://127.0.0.1/",
    "http://10.0.0.5/",
    "http://192.168.1.1/",
    "http://172.20.0.1/",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/",
    "http://2130706433/",
    "file:///etc/passwd",
    "https://user:pw@example.com/",
    "https://example.com:8080/",
    "http://printer.local/",
    "http://metadata.internal/",
  ])("blocks %s", (u) => expect(isSafePublicUrl(u)).toBe(false));
});

describe("classifySource", () => {
  it("tags .gov as Primary/Official", () =>
    expect(classifySource("https://www.cdc.gov/flu").kind).toBe("primary"));
  it("tags who.int as Primary/Official", () =>
    expect(classifySource("https://www.who.int/q").kind).toBe("primary"));
  it("tags .edu as Academic", () =>
    expect(classifySource("https://cs.stanford.edu/a").kind).toBe("academic"));
  it("tags pages with a DOI tag as Academic", () =>
    expect(classifySource("https://foo.org/p", { citation_doi: "10.1/x" }).kind).toBe("academic"));
  it("tags reuters as News", () =>
    expect(classifySource("https://www.reuters.com/world/x").kind).toBe("news"));
  it("tags medium as Blog", () =>
    expect(classifySource("https://medium.com/@a/b").kind).toBe("blog"));
  it("tags reddit as Forum/Social", () =>
    expect(classifySource("https://www.reddit.com/r/x").kind).toBe("social"));
  it("falls back to Unknown", () =>
    expect(classifySource("https://randomshop.example/about").kind).toBe("unknown"));
  it("reads publish date from metadata", () =>
    expect(detectDate({ "article:published_time": "2024-03-05T10:00:00Z" }).date).toBe(
      "2024-03-05",
    ));
  it("ignores future dates", () => expect(detectDate({ date: "2999-01-01" }).date).toBeNull());
});

describe("citations", () => {
  it("removes citations to sources that were not fetched", () =>
    expect(sanitizeCitations("A [1] B [7] C [2, 9]", 3)).toBe("A [1] B  C [2]"));
  it("drops disagreements that lack two cited sides", () => {
    const r = validateDisagreements(
      [
        {
          claim: "x",
          sides: [
            { position: "yes", sources: [1] },
            { position: "no", sources: [2] },
          ],
        },
        {
          claim: "y",
          sides: [
            { position: "yes", sources: [1] },
            { position: "no", sources: [99] },
          ],
        },
      ],
      3,
    );
    expect(r.map((d) => d.claim)).toEqual(["x"]);
  });
  it("parses fenced JSON", () =>
    expect(extractJson('ok ```json\n["a","b"]\n```')).toEqual(["a", "b"]));
});
