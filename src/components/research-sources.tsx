import { ExternalLink } from "lucide-react";
import { KIND_LABEL, type SourceKind } from "@/lib/research/source-trust";
import type { ResearchSource } from "@/lib/research/types";

export function ResearchSources({ sources, onFollowUp }: {
  sources: ResearchSource[];
  onFollowUp?: ((source: ResearchSource) => void) | undefined;
}) {
  if (!sources.length) return null;
  return (
    <section className="space-y-3" aria-label="Fetched sources">
      <h2 className="font-display text-sm font-semibold text-foreground">
        Sources ({sources.length})
      </h2>
      <ol className="grid gap-2.5 sm:grid-cols-2">
        {sources.map((source) => (
          <li
            key={`${source.n}:${source.url}`}
            id={`research-source-${source.n}`}
            className="hover-lift glass-card min-w-0 rounded-xl p-3.5"
          >
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="flex items-start gap-2 text-sm font-semibold text-card-foreground transition-colors hover:text-primary-glow"
            >
              <span className="min-w-0 flex-1 break-words">
                <span className="mr-1.5 rounded-md bg-primary/15 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-primary-glow">
                  {source.n}
                </span>
                {source.title}
              </span>
              <ExternalLink
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </a>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span
                title={source.reason}
                className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary-glow"
              >
                {KIND_LABEL[isSourceKind(source.kind) ? source.kind : "unknown"]}
              </span>
              {source.publishedAt && (
                <span className="text-muted-foreground">Published {source.publishedAt}</span>
              )}
            </div>
            <p className="mt-2 break-words text-xs leading-relaxed text-muted-foreground">
              Why this label: {source.reason}
            </p>
            {source.dateReason && (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Date: {source.dateReason}
              </p>
            )}
            {source.retrievedAt && (
              <p className="mt-1 text-xs text-muted-foreground">
                Retrieved {new Date(source.retrievedAt).toLocaleString()}
              </p>
            )}
            {source.contentKind === "snippet" && (
              <p className="mt-1 text-xs text-muted-foreground">Search snippet only</p>
            )}
            {source.excerpt && (
              <details className="mt-2 text-xs text-muted-foreground">
                <summary className="cursor-pointer font-medium">View retrieved text</summary>
                <p className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap">{source.excerpt}</p>
              </details>
            )}
            {onFollowUp && (
              <button type="button" onClick={() => onFollowUp(source)}
                className="mt-2 text-xs font-medium text-primary-glow underline underline-offset-2">
                Research this article
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function isSourceKind(value: string): value is SourceKind {
  return (
    value === "primary" ||
    value === "news" ||
    value === "academic" ||
    value === "blog" ||
    value === "social" ||
    value === "unknown"
  );
}
