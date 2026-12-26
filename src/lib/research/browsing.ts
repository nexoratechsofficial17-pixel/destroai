export type BrowsingDepth = "quick" | "browse" | "deep";

export const BROWSING_OPTIONS: Record<BrowsingDepth, {
  label: string;
  description: string;
  queryLimit: number;
  resultsPerQuery: number;
}> = {
  quick: { label: "Quick search", description: "A short answer from a focused search.", queryLimit: 1, resultsPerQuery: 3 },
  browse: { label: "Live browse", description: "Read and compare pages from a focused search.", queryLimit: 1, resultsPerQuery: 5 },
  deep: { label: "Deep research", description: "Investigate several searches and compare sources.", queryLimit: 4, resultsPerQuery: 4 },
};

export function browsingDepth(value: unknown): BrowsingDepth {
  return value === "quick" || value === "browse" || value === "deep" ? value : "deep";
}

/** Conservative intent detection for questions whose answers change over time. */
export function needsLiveSearch(question: string): boolean {
  const q = question.trim();
  if (!q || q.length > 2000) return false;
  return /\b(latest|breaking news|live score|live scores|today(?:'s)?|yesterday(?:'s)?|right now|current (?:price|prices|weather|score|scores|exchange rate|exchange rates|version|release|news)|weather (?:in|for)|stock price|exchange rate|most recent|this (?:week|month|year))\b/i.test(q) ||
    /\bwho (?:won|is winning)\b.*\b(match|game|series|final|vs\.?|versus)\b/i.test(q);
}

export function sourceFollowUp(title: string, url: string, question: string): string {
  return `${question.trim()}\nFocus on the article “${title}” (${url}). Find supporting sources for this article.`;
}
