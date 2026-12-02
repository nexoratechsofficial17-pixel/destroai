import { ExternalLink } from "lucide-react";
import { KIND_LABEL, type SourceKind } from "@/lib/research/source-trust";
import type { ResearchSource } from "@/lib/research/types";

export function ResearchSources({ sources }: { sources: ResearchSource[] }) {
  if (!sources.length) return null;
  return (
    <section className="space-y-3" aria-label="Fetched sources">
      <h2 className="font-display text-sm font-semibold text-foreground">Sources read ({sources.length})</h2>
      <ol className="grid gap-2 sm:grid-cols-2">
        {sources.map((source) => (
          <li key={`${source.n}:${source.url}`} id={`research-source-${source.n}`} className="min-w-0 rounded-lg border border-border bg-card p-3">
            <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-start gap-2 text-sm font-medium text-foreground hover:text-primary">
              <span className="min-w-0 flex-1 break-words">[{source.n}] {source.title}</span>
              <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span title={source.reason} className="rounded-full border border-border bg-muted px-2 py-0.5 text-muted-foreground">
                {KIND_LABEL[isSourceKind(source.kind) ? source.kind : "unknown"]}
              </span>
              {source.publishedAt && <span className="text-muted-foreground">Published {source.publishedAt}</span>}
            </div>
            <p className="mt-2 break-words text-xs text-muted-foreground">Why this label: {source.reason}</p>
            {source.dateReason && <p className="mt-1 text-xs text-muted-foreground">Date: {source.dateReason}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function isSourceKind(value: string): value is SourceKind {
  return value === "primary" || value === "news" || value === "academic" || value === "blog" || value === "social" || value === "unknown";
}