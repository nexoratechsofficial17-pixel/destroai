import { createFileRoute } from "@tanstack/react-router";
import { ResearchPage } from "./research";

export const Route = createFileRoute("/_authenticated/agent")({
  head: () => ({ meta: [{ title: "Browsing Agent — Destro AI" }] }),
  validateSearch: (search: Record<string, unknown>): { question?: string } => ({
    question: typeof search["question"] === "string" ? search["question"] : "",
  }),
  component: AgentPage,
});

function AgentPage() {
  const { question } = Route.useSearch();
  return <ResearchPage initialQuestion={question} agent />;
}
