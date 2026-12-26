import { describe, expect, it } from "vitest";
import {
  decodeCompareAnswers,
  encodeCompareAnswers,
  getResearchVerdict,
  linkResearchCitations,
  MAX_RESEARCH_INPUT_CHARS,
} from "./workspace";
import type { ResearchSource } from "./types";

const sources: ResearchSource[] = [
  {
    n: 1,
    url: "https://www.who.int/page",
    title: "WHO",
    kind: "primary",
    reason: "Official source",
    publishedAt: null,
    dateReason: null,
    snippet: "",
    subQuestion: "",
  },
];

describe("research workspace helpers", () => {
  it("sets the research and pasted-claim input cap to 12,000 characters", () => {
    expect(MAX_RESEARCH_INPUT_CHARS).toBe(12000);
  });

  it("round-trips both compare answers for saved sessions", () => {
    const answers = { fast: "Short answer", deep: "Longer answer" };
    expect(decodeCompareAnswers(encodeCompareAnswers(answers))).toEqual(answers);
    expect(decodeCompareAnswers("not-json")).toEqual({ fast: "", deep: "" });
  });

  it("links only citations whose pages were fetched", () => {
    expect(linkResearchCitations("Claim [1], unsupported [4].", sources)).toBe(
      "Claim [1](https://www.who.int/page), unsupported [4].",
    );
  });

  it.each([
    ["Verdict: supported", "Supported"],
    ["## Verdict: not enough evidence", "Not Enough Evidence"],
    ["No verdict given", null],
  ])("reads the fact-check verdict from %s", (text, expected) =>
    expect(getResearchVerdict(text)).toBe(expected),
  );
});
