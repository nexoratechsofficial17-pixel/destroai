import { describe, expect, it } from "vitest";
import { parseAssignments, parseProjects } from "./projects";

describe("parseProjects", () => {
  it("keeps well-formed projects and drops junk", () => {
    const raw = JSON.stringify([
      { id: "1", name: "Alpha", instructions: "Be terse", created_at: "a", updated_at: "b" },
      { id: 2, name: "bad id" },
      { name: "no id" },
      "nope",
      null,
    ]);
    const parsed = parseProjects(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.name).toBe("Alpha");
  });

  it("returns [] for null/garbage", () => {
    expect(parseProjects(null)).toEqual([]);
    expect(parseProjects("{oops")).toEqual([]);
    expect(parseProjects("{}")).toEqual([]);
  });
});

describe("parseAssignments", () => {
  it("keeps only string values", () => {
    expect(parseAssignments(JSON.stringify({ c1: "p1", c2: 5, c3: null }))).toEqual({ c1: "p1" });
  });

  it("returns {} for garbage", () => {
    expect(parseAssignments(null)).toEqual({});
    expect(parseAssignments("[1,2]")).toEqual({});
  });
});
