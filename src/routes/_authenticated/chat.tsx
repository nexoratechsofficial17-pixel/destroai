import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import { Menu } from "lucide-react";
import { ChatSidebar } from "@/components/chat-sidebar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DestroWordmark } from "@/components/destro-logo";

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

function ChatLayout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex h-dvh bg-background">
      <aside className="hidden w-72 shrink-0 border-r border-sidebar-border md:block">
        <ChatSidebar />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">Chats</SheetTitle>
          <ChatSidebar onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-border px-3 py-2 md:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded p-2 hover:bg-muted">
            <Menu className="h-5 w-5" />
          </button>
          <DestroWordmark />
        </header>
        <Outlet />
      </div>
    </div>
  );
}
