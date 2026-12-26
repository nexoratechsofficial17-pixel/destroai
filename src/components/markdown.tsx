import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";

function Pre({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  return (
    <div className="group/code group relative">
      <button
        type="button"
        aria-label={copied ? "Code copied" : "Copy code"}
        onClick={() => {
          navigator.clipboard
            .writeText(ref.current?.innerText ?? "")
            .then(() => {
              setCopied(true);
              if (timer.current) window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => setCopied(false), 1600);
            })
            .catch(() => {
              /* clipboard permission denied — leave the button state unchanged */
            });
        }}
        className={`hover-reveal absolute right-2.5 top-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold backdrop-blur-md transition-[opacity,color,background-color,border-color,transform] duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          copied
            ? "border-primary/50 bg-primary/20 text-primary-glow"
            : "border-border bg-card/85 text-muted-foreground hover:border-primary/50 hover:text-foreground"
        }`}
      >
        {copied ? (
          <span className="animate-pop-in inline-flex items-center gap-1.5">
            <Check className="h-3 w-3" /> Copied
          </span>
        ) : (
          <>
            <Copy className="h-3 w-3" /> Copy
          </>
        )}
      </button>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-destro text-[15px] text-foreground">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { ignoreMissing: true }]]}
        components={{
          pre: Pre,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">
              {children}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
