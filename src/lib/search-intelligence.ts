/**
 * Destro Search Intelligence – Question type detection and smart modes.
 * Auto-detects question category and adapts answer style, source prioritization,
 * and follow-up suggestions accordingly.
 * 
 * All secrets remain server-side only. Client-only imports are safe.
 */

/** All supported search modes */
export type SearchMode = 
  | "general"
  | "news" 
  | "sports"
  | "education"
  | "tech"
  | "programming"
  | "business"
  | "entertainment";

/** Detect question type from natural language query */
export function detectQuestionType(question: string): SearchMode {
  const lower = question.toLowerCase().trim();
  
  // Sports detection
  const sportsKeywords = ["cricket", "football", "soccer", "basketball", "tennis", "hockey", "rugby", "golf", "score", "winner", "match", "series", "tournament", "player", "wicket", "run", "over", "inning"];
  const hasSports = sportsKeywords.some(k => lower.includes(k));
  if (hasSports) return "sports";
  
  // News & current affairs
  const newsKeywords = ["news", "today", "happened", "world", "current", "happening", "recent"];
  const hasNews = newsKeywords.some(k => lower.includes(k));
  if (hasNews) return "news";
  
  // Technology & AI
  const techKeywords = ["ai", "artificial intelligence", "tech", "latest", "development", "innovation", "software", "app"];
  const hasTech = techKeywords.some(k => lower.includes(k));
  if (hasTech) return "tech";
  
  // Programming & development
  const progKeywords = ["programming", "code", "javascript", "python", "html", "css", "debug", "function", "algorithm", "library"];
  const hasProg = progKeywords.some(k => lower.includes(k));
  if (hasProg) return "programming";
  
  // Business & finance
  const bizKeywords = ["finance", "stock", "market", "business", "economy", "investment", "bank", "crypto", "currency"];
  const hasBiz = bizKeywords.some(k => lower.includes(k));
  if (hasBiz) return "business";
  
  // Education & learning
  const eduKeywords = ["education", "learn", "study", "tutorial", "guide", "how", "what is", "explain"];
  const hasEdu = eduKeywords.some(k => lower.includes(k.replace("what is", "whatis")));
  if (hasEdu) return "education";
  
  // Entertainment
  const entKeywords = ["movie", "film", "celebrity", "music", "concert", "show", "tv", "entertainment"];
  const hasEnt = entKeywords.some(k => lower.includes(k));
  if (hasEnt) return "entertainment";
  
  // Default to general
  return "general";
};

/** Mode-specific answer configuration */
export interface ModeConfig {
  name: string;
  hint: string;
  sourcePriority: ("authoritative" | "recent" | "popular")[];
  answerStyle: "concise" | "detailed" | "balanced";
  includeFollowUps: boolean;
}

/** Mode configurations – adapted answer styles */
export const MODE_CONFIGS: Record<SearchMode, ModeConfig> = {
  general: {
    name: "General Knowledge",
    hint: "Broad overview from multiple sources",
    sourcePriority: ["authoritative", "recent"],
    answerStyle: "balanced",
    includeFollowUps: true,
  },
  sports: {
    name: "Sports & Live Scores",
    hint: "Winner, score, highlights, player stats",
    sourcePriority: ["recent", "authoritative"],
    answerStyle: "balanced",
    includeFollowUps: true,
  },
  news: {
    name: "News & Current Affairs",
    hint: "Latest developments, multiple viewpoints",
    sourcePriority: ["recent", "authoritative"],
    answerStyle: "detailed",
    includeFollowUps: true,
  },
  education: {
    name: "Education & Learning",
    hint: "Clear explanation, authoritative references",
    sourcePriority: ["authoritative"],
    answerStyle: "detailed",
    includeFollowUps: true,
  },
  tech: {
    name: "Technology & AI",
    hint: "Latest developments, product info, expert analysis",
    sourcePriority: ["recent", "authoritative"],
    answerStyle: "balanced",
    includeFollowUps: true,
  },
  programming: {
    name: "Programming & Development",
    hint: "Code examples, best practices, documentation",
    sourcePriority: ["authoritative"],
    answerStyle: "detailed",
    includeFollowUps: true,
  },
  business: {
    name: "Business & Finance",
    hint: "Market data, company info, financial trends",
    sourcePriority: ["recent", "authoritative"],
    answerStyle: "detailed",
    includeFollowUps: true,
  },
  entertainment: {
    name: "Entertainment",
    hint: "Celebrity, releases, events, reviews",
    sourcePriority: ["recent"],
    answerStyle: "concise",
    includeFollowUps: true,
  },
};

/** Get mode config by mode */
export function getModeConfig(mode: SearchMode): ModeConfig {
  return MODE_CONFIGS[mode] || MODE_CONFIGS.general;
}

/** Cricket-specific match result types */
export interface CricketMatchResult {
  teams: [string, string];       // e.g. ["India", "Sri Lanka"]
  winner: string | null;         // e.g. "India" or null if no result
  result: string | null;         // e.g. "India won by 5 wickets"
  format: string;                // e.g. "ODI", "T20", "Test"
  playerOfMatch: string | null;  // e.g. "Virat Kohli"
  scores: {
    team1: { runs: number; wickets: number; overs: number };
    team2: { runs: number; wickets: number; overs: number };
  };
  highlights: string[];          // Key match moments
  source: { name: string; url: string; date?: string };
}

/** Detect cricket match query and extract teams */
export function detectCricketQuery(question: string): { match: CricketMatchResult | null; teams: [string, string] | null } {
  const lower = question.toLowerCase().trim();
  
  // Pattern: "who won [team1] vs [team2]" or "[team1] vs [team2]" or "SL vs IN"
  const vsParts = lower.split("vs");
  
  if (vsParts.length >= 2) {
    const team1 = (vsParts[0] ?? "").replace(/who.*won|result|match/gi, "").trim();
    const team2 = (vsParts[1] ?? "").trim();
    
    if (team1 && team2 && team1 !== team2) {
      return {
        teams: [team1, team2] as [string, string],
        match: null,
      };
    }
  }
  
  // Pattern: "SL vs IN" (abbreviated)
  const abbreviated = lower.match(/^([a-z]+)\s+vs\s+([a-z]+)/i);
  if (abbreviated) {
    return {
      teams: [abbreviated[1], abbreviated[2]] as [string, string],
      match: null,
    };
  }
  
  return { match: null, teams: null };
}

/** Smart follow-up question suggestions based on mode and context */
export function generateFollowUpSuggestions(
  mode: SearchMode, 
  originalQuestion: string
): string[] {
  const suggestions: string[] = [];
  const lower = originalQuestion.toLowerCase();
  
  if (mode === "sports") {
    if (!lower.includes("player") && !lower.includes("wicket") && !lower.includes("run")) {
      suggestions.push("Who was the Player of the Match?");
    }
    if (!lower.includes("inning") && !lower.includes("overs") && !lower.includes("format")) {
      suggestions.push("What was the match format?");
    }
    suggestions.push("What were the key highlights?");
  }
  
  if (mode === "news") {
    suggestions.push("What are the latest updates on this?");
    suggestions.push("What do other sources say?");
  }
  
  if (mode === "education" || mode === "tech") {
    suggestions.push("Can you explain this simply?");
    suggestions.push("What are the practical applications?");
  }
  
  if (mode === "programming") {
    suggestions.push("What's the best library for this?");
    suggestions.push("Are there common pitfalls to avoid?");
  }
  
  if (suggestions.length < 2) {
    suggestions.push("Tell me more about this.");
    suggestions.push("What's the context?");
  }
  
  return suggestions.slice(0, 3);
}