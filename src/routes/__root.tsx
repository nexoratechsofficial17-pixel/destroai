import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, RefreshCw, TriangleAlert } from "lucide-react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AmbientBackdrop } from "@/components/ambient-background";
import { CosmosLayer } from "@/components/cosmos-layer";
import { DestroMark } from "@/components/destro-logo";
import { FxLayer } from "@/components/fx-layer";
import { supabase } from "@/integrations/supabase/client";
import { themeBootScript } from "@/lib/theme";

const CHUNK_LOAD_RETRY_KEY = "destroai-chunk-load-retry";

function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /failed to fetch dynamically imported module|importing a module script failed|chunkloaderror/i.test(
    message,
  );
}

function retryPageAfterChunkLoadError() {
  try {
    const now = Date.now();
    const lastRetry = Number(window.sessionStorage.getItem(CHUNK_LOAD_RETRY_KEY) || "0");
    if (lastRetry && now - lastRetry < 30000) return;
    window.sessionStorage.setItem(CHUNK_LOAD_RETRY_KEY, String(now));
    window.location.reload();
  } catch {
    // Keep the root error screen usable when browser storage is unavailable.
  }
}

const chunkLoadRecoveryScript = `(() => {
  const retryKey = "${CHUNK_LOAD_RETRY_KEY}";
  const reloadForChunkError = (message) => {
    if (!/failed to fetch dynamically imported module|importing a module script failed|chunkloaderror/i.test(message)) return;
    try {
      const now = Date.now();
      const lastRetry = Number(window.sessionStorage.getItem(retryKey) || "0");
      if (lastRetry && now - lastRetry < 30000) return;
      window.sessionStorage.setItem(retryKey, String(now));
      window.location.reload();
    } catch {}
  };
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    reloadForChunkError(typeof reason === "string" ? reason : reason?.message || "");
  });
  window.addEventListener("error", (event) => reloadForChunkError(event.message || event.error?.message || ""));
})();`;

function NotFoundComponent() {
  return (
    <div className="animate-page-enter relative flex min-h-dvh flex-1 items-center justify-center px-4 py-16">
      <div className="glass-card w-full max-w-md rounded-3xl px-7 py-10 text-center">
        <DestroMark className="animate-float mx-auto h-16 w-16 drop-shadow-[0_0_24px_rgba(22,119,255,0.45)]" />
        <p className="text-gradient-accent font-display mt-6 text-7xl font-bold leading-none">
          404
        </p>
        <h1 className="font-display mt-4 text-xl font-semibold text-foreground">
          Lost in the midnight peaks
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          This page doesn't exist or has been moved.
        </p>
        <Link
          to="/"
          className="btn-gradient mt-7 inline-flex h-11 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to home
        </Link>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const missingServiceConfiguration =
    error instanceof Error && /Missing Supabase environment variable\(s\):/.test(error.message);
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
    if (isChunkLoadError(error)) retryPageAfterChunkLoadError();
  }, [error]);
  return (
    <div className="animate-page-enter relative flex min-h-dvh flex-1 items-center justify-center px-4 py-16">
      <div className="glass-card w-full max-w-md rounded-3xl px-7 py-10 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary-glow shadow-[0_0_28px_-6px_rgb(var(--primary-rgb)/0.6)]">
          <TriangleAlert className="h-6 w-6" />
        </span>
        <h1 className="font-display mt-5 text-xl font-semibold tracking-tight text-foreground">
          {missingServiceConfiguration ? "Application configuration missing" : "This page didn't load"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {missingServiceConfiguration
            ? "The app's required service configuration is unavailable. The project owner needs to restore it before this page can load."
            : "Something went wrong on our end. Try refreshing or head back home."}
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (isChunkLoadError(error)) {
                window.location.reload();
                return;
              }
              router.invalidate();
              reset();
            }}
            className="btn-gradient inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <RefreshCw className="h-4 w-4" />
            Try again
          </button>
          <a
            href="/"
            className="inline-flex h-10 items-center justify-center rounded-xl border border-input bg-transparent px-5 text-sm font-semibold text-foreground transition-colors hover:border-primary/60 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Destro AI — by Nexora Techs Dev" },
      {
        name: "description",
        content: "Destro AI is a fast, thoughtful AI assistant by Nexora Techs Dev.",
      },
      { name: "author", content: "Nexora Techs Dev" },
      { name: "theme-color", content: "#050810" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Sora:wght@500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <script dangerouslySetInnerHTML={{ __html: chunkLoadRecoveryScript }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  useEffect(() => {
    try {
      const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
        router.invalidate();
        if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
      });
      setServiceUnavailable(false);
      return () => data.subscription.unsubscribe();
    } catch (error) {
      console.error("Unable to initialize the application service", error);
      setServiceUnavailable(true);
      return undefined;
    }
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={220} skipDelayDuration={120}>
        <AmbientBackdrop />
        <CosmosLayer />
        <div className="relative z-10 flex min-h-dvh flex-col">
          {serviceUnavailable && (
            <div role="alert" className="mx-auto mt-4 max-w-lg rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground">
              An application service is unavailable. Some features may not work. Please try again later.
            </div>
          )}
          <Outlet />
        </div>
        <FxLayer />
        <Toaster richColors position="top-center" />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
