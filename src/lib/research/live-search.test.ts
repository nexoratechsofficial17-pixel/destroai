import { expect, it } from "vitest";
import { bingSearchResults } from "./web-search.server";

// Opt in to the network check with RUN_LIVE_SEARCH_TEST=1.
it.runIf(process.env["RUN_LIVE_SEARCH_TEST"] === "1")(
  "returns live women's cricket search results",
  async () => {
    const results = await bingSearchResults("women's cricket upcoming matches fixtures", 3);
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((result) => result.url.startsWith("http"))).toBe(true);
  },
  30000,
);
