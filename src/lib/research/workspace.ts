import type { ResearchSource } from "./types";

export const MAX_RESEARCH_INPUT_CHARS = 12000;

export type CompareAnswers = { fast: string; deep: string };

export function encodeCompareAnswers(answers: CompareAnswers): string {
  return JSON.stringify(answers);
}

export function decodeCompareAnswers(report: string): CompareAnswers {
  try {
    const value: unknown = JSON.parse(report);
    if (!value || typeof value !== "object") return { fast: "", deep: "" };
    const row = value as Record<string, unknown>;
    return {
      fast: typeof row["fast"] === "string" ? row["fast"] : "",
      deep: typeof row["deep"] === "string" ? row["deep"] : "",
    };
  } catch {
    return { fast: "", deep: "" };
  }
}

export function linkResearchCitations(text: string, sources: ResearchSource[]): string {
  return text.replace(/\[(\d+)\]/g, (match, raw: string) => {
    const n = Number(raw);
    const source = sources.find((item) => item.n === n && isHttpUrl(item.url));
    return source ? `[${n}](${source.url})` : match;
  });
}

export function getResearchVerdict(text: string): string | null {
  const match = text.match(
    /^\s*(?:#{1,4}\s*)?(?:verdict\s*:\s*)?(supported|contradicted|mixed|not enough evidence)\b/im,
  );
  return match?.[1]?.replace(/\b\w/g, (letter) => letter.toUpperCase()) ?? null;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
