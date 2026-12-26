import { SandpackConsole, SandpackPreview, SandpackProvider } from "@codesandbox/sandpack-react";
import type { CodeFile } from "@/lib/code-workspace";
import { toSandpackFiles } from "@/lib/code-workspace";

/**
 * Live HTML/CSS/JS preview with console output via Sandpack (runs the
 * project's web files in a sandboxed browser runtime).
 */
export function CodingPreview({ files }: { files: CodeFile[] }) {
  return (
    <SandpackProvider
      template="vanilla"
      files={toSandpackFiles(files)}
      options={{ bundlerURL: "https://sandpack.codesandbox.io/", externalResources: [] }}
    >
      <div className="overflow-hidden rounded-xl border border-border">
        <SandpackPreview
          showNavigator={false}
          showOpenInCodeSandbox={false}
          showRefreshButton
          className="min-h-[320px]"
        />
      </div>
      <div className="mt-3 overflow-hidden rounded-xl border border-border">
        <p className="border-b border-border bg-surface/70 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Console
        </p>
        <SandpackConsole />
      </div>
    </SandpackProvider>
  );
}
