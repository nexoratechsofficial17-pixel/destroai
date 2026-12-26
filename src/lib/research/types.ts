import type { SourceKind } from "./source-trust";
import type { Disagreement } from "./citations";

export type ResearchSource = {
  n: number;
  url: string;
  title: string;
  kind: SourceKind;
  reason: string;
  publishedAt: string | null;
  dateReason: string | null;
  snippet: string;
  subQuestion: string;
  retrievedAt?: string;
  contentKind?: "page" | "snippet";
  excerpt?: string;
};

export type ResearchEvent =
  | { type: "status"; text: string }
  | { type: "subquestions"; items: string[] }
  | { type: "source"; source: ResearchSource }
  | { type: "report"; text: string }
  | { type: "compare-answer"; side: "fast" | "deep"; text: string }
  | { type: "compare-error"; side: "fast" | "deep"; message: string }
  | { type: "disagreements"; items: Disagreement[] }
  | { type: "done" }
  | { type: "error"; message: string };
