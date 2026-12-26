import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { Menu, SquarePen } from "lucide-react";
import { ChatSidebar } from "@/components/chat-sidebar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DestroWordmark } from "@/components/destro-logo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({
    meta: [
      { title: "Chat — Destro AI" },
      { name: "description", content: "Chat with Destro AI." },
      { property: "og:title", content: "Chat — Destro AI" },
      { property: "og:description", content: "Chat with Destro AI, powered by Nexora Techs Dev." },
    ],
  }),
  component: ChatLayout,
});

const COLLAPSED_KEY = "destro-sidebar-collapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function ChatLayout() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [focusSearchTick, setFocusSearchTick] = useState(0);

  const toggleCollapse = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* storage unavailable — preference still applies for this session */
      }
      return next;
    });
  }, []);

  const requestExpand = useCallback((focus: "search" | null) => {
    setCollapsed(false);
    try {
      localStorage.setItem(COLLAPSED_KEY, "0");
    } catch {
      /* ignore */
    }
    if (focus === "search") setFocusSearchTick((n) => n + 1);
  }, []);

  return (
    <div className="animate-page-enter flex h-dvh min-h-0 overflow-hidden">
      <aside
        className={cn(
          "hidden shrink-0 overflow-hidden border-r border-sidebar-border transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:block",
          collapsed ? "w-[68px]" : "w-72",
        )}
        aria-label="Sidebar"
      >
        <div className={cn("h-full", collapsed ? "w-[68px]" : "w-72")}>
          <ChatSidebar
            collapsed={collapsed}
            onToggleCollapse={toggleCollapse}
            onRequestExpand={requestExpand}
            focusSearchTick={focusSearchTick}
          />
        </div>
      </aside>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="left"
          className="w-[300px] max-w-[86vw] border-sidebar-border bg-sidebar p-0"
        >
          <SheetTitle className="sr-only">Chats</SheetTitle>
          <ChatSidebar onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="glass-header flex items-center gap-2 border-b border-border/80 px-2.5 py-2 md:hidden">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-[color,background-color,transform] duration-200 hover:bg-accent hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link
            to="/chat"
            className="min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <DestroWordmark />
          </Link>
          <Link
            to="/chat"
            aria-label="New chat"
            className="ml-auto flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface/70 text-primary-glow transition-[border-color,background-color,transform,box-shadow] duration-200 hover:border-primary/50 hover:shadow-[0_0_18px_-6px_rgb(var(--primary-rgb)/0.7)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <SquarePen className="h-4 w-4" />
          </Link>
        </header>
        <Outlet />
      </div>
    </div>
  );
}
