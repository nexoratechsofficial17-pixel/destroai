import { describe, expect, it } from "vitest";
import { browsingDepth, needsLiveSearch, sourceFollowUp } from "./browsing";

describe("browsing intent", () => {
  it("recognizes current information requests", () => {
    expect(needsLiveSearch("What is the latest Python version?")).toBe(true);
    expect(needsLiveSearch("What is the weather in Delhi today?")).toBe(true);
    expect(needsLiveSearch("Who won the cricket match yesterday?")).toBe(true);
    expect(needsLiveSearch("research what matches are there in womens cricket")).toBe(true);
    expect(needsLiveSearch("What matches are there in women's cricket?")).toBe(true);
    expect(needsLiveSearch("Show upcoming cricket fixtures")).toBe(true);
  });
  it("leaves general explanations to the assistant", () => {
    expect(needsLiveSearch("Explain photosynthesis")).toBe(false);
    expect(needsLiveSearch("What is Python?")).toBe(false);
  });
  it("defaults unknown modes to deep research", () => {
    expect(browsingDepth("quick")).toBe("quick");
    expect(browsingDepth("other")).toBe("deep");
  });
  it("retains the selected article in follow-up questions", () => {
    expect(sourceFollowUp("Example", "https://example.com/article", "Summarize"))
      .toContain("https://example.com/article");
  });
});
