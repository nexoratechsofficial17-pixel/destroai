import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ChevronDown,
  Code2,
  FolderKanban,
  ImagePlus,
  LogOut,
  MessagesSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  SearchX,
  Settings,
  Telescope,
  Trash2,
  X,
  Mic,
  BookOpen,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { conversationsQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { DestroMark, DestroWordmark } from "@/components/destro-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Conversation = {
  id: string;
  title: string;
  pinned: boolean;
  model: string;
  updated_at: string;
};

type SectionsState = { pinned: boolean; recent: boolean; search: boolean };
const SECTIONS_KEY = "destro-sidebar-sections";

export type ChatSidebarProps = {
  onNavigate?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onRequestExpand?: (focus: "search" | null) => void;
  focusSearchTick?: number;
};

function RailTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function SidebarSection({
  label,
  count,
  open,
  onToggle,
  children,
}: {
  label: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="mb-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="group flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            open ? "rotate-0" : "-rotate-90",
          )}
        />
        <span>{label}</span>
        <span className="ml-auto rounded-full border border-border/70 bg-surface/60 px-1.5 py-px text-[10px] font-semibold tabular-nums tracking-normal text-muted-foreground">
          {count}
        </span>
      </button>
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden" inert={!open || undefined}>
          <div className="space-y-0.5 pb-1 pt-0.5">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function ChatSidebar({
  onNavigate,
  collapsed = false,
  onToggleCollapse,
  onRequestExpand,
  focusSearchTick = 0,
}: ChatSidebarProps) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { id?: string };
  const { data, isLoading, error } = useQuery(conversationsQuery);
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [sections, setSections] = useState<SectionsState>({ pinned: true, recent: true, search: true });
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SECTIONS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SectionsState>;
      setSections({
        pinned: parsed.pinned !== false,
        recent: parsed.recent !== false,
        search: parsed.search !== false,
      });
    } catch {
      /* ignore malformed preference */
    }
  }, []);

  function toggleSection(key: keyof SectionsState) {
    setSections((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (collapsed) onRequestExpand?.("search");
        else searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [collapsed, onRequestExpand]);

  useEffect(() => {
    if (focusSearchTick > 0 && !collapsed) {
      const t = window.setTimeout(() => searchRef.current?.focus(), 280);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [focusSearchTick, collapsed]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((c) => !term || c.title.toLowerCase().includes(term));
  }, [data, q]);
  const pinnedChats = useMemo(() => filtered.filter((c) => c.pinned), [filtered]);
  const recentChats = useMemo(() => filtered.filter((c) => !c.pinned), [filtered]);
  const searching = q.trim().length > 0;

  async function update(id: string, patch: { title?: string; pinned?: boolean }) {
    const { error: err } = await supabase.from("conversations").update(patch).eq("id", id);
    if (err) {
      toast.error("Couldn't update that chat.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["conversations"] });
  }

  async function remove(id: string) {
    const { error: err } = await supabase.from("conversations").delete().eq("id", id);
    setDeleting(null);
    if (err) {
      toast.error("Couldn't delete that chat.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["conversations"] });
    if (params.id === id) navigate({ to: "/chat" });
    toast.success("Chat deleted");
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  /* ---------------------------------------------------------------- */
  /* Collapsed icon rail (desktop)                                     */
  /* ---------------------------------------------------------------- */
  if (collapsed) {
    const railButton =
      "group relative flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground transition-[color,background-color,transform] duration-200 hover:bg-sidebar-accent hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
    const railIcon = "h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110";
    return (
      <div className="sidebar-surface flex h-full flex-col items-center gap-1.5 py-3.5">
        <Link
          to="/chat"
          onClick={onNavigate}
          aria-label="Destro AI"
          className="mb-2 rounded-xl transition-transform duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <DestroMark className="h-9 w-9 drop-shadow-[0_0_12px_rgba(22,119,255,0.4)]" />
        </Link>

        <RailTip label="New chat">
          <Link
            to="/chat"
            onClick={onNavigate}
            aria-label="New chat"
            className="btn-gradient group flex h-10 w-10 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="h-[18px] w-[18px] transition-transform duration-200 group-hover:rotate-90" />
          </Link>
        </RailTip>

        <RailTip label="Search chats">
          <button
            type="button"
            onClick={() => {
              setRenaming(null);
              onRequestExpand?.("search");
            }}
            aria-label="Search chats"
            className={railButton}
          >
            <Search className={railIcon} />
          </button>
        </RailTip>

        <RailTip label="Destro Search">
          <Link
            to="/research"
            onClick={onNavigate}
            aria-label="Destro Search Intelligence"
            className={railButton}
          >
            <Search className={railIcon} />
          </Link>
        </RailTip>

        <RailTip label="Study Mode">
          <Link
            to="/study"
            onClick={onNavigate}
            aria-label="Study Mode"
            className={railButton}
          >
            <BookOpen className={railIcon} />
          </Link>
        </RailTip>

        <RailTip label="Browsing Agent">
          <Link to="/agent" onClick={onNavigate} aria-label="Browsing Agent" className={railButton}>
            <Telescope className={railIcon} />
          </Link>
        </RailTip>
        <RailTip label="School Mode">
          <Link to="/school" onClick={onNavigate} aria-label="School Mode" className={railButton}>
            <BookOpen className={railIcon} />
          </Link>
        </RailTip>

        <div className="my-1 h-px w-7 bg-sidebar-border" aria-hidden="true" />

        <RailTip label="All chats">
          <button
            type="button"
            onClick={() => onRequestExpand?.(null)}
            aria-label="Show all chats"
            className={railButton}
          >
            <MessagesSquare className={railIcon} />
          </button>
        </RailTip>

        <RailTip label="Research">
          <Link to="/research" onClick={onNavigate} aria-label="Research" className={railButton}>
            <Telescope className={railIcon} />
          </Link>
        </RailTip>

        <RailTip label="Projects">
          <Link to="/projects" onClick={onNavigate} aria-label="Projects" className={railButton}>
            <FolderKanban className={railIcon} />
          </Link>
        </RailTip>

        <RailTip label="Image Studio">
          <Link to="/images" onClick={onNavigate} aria-label="Image Studio" className={railButton}>
            <ImagePlus className={railIcon} />
          </Link>
        </RailTip>

        <RailTip label="Coding">
          <Link to="/coding" onClick={onNavigate} aria-label="Coding" className={railButton}>
            <Code2 className={railIcon} />
          </Link>
        </RailTip>

        <div className="flex-1" />

        {onToggleCollapse && (
          <RailTip label="Expand sidebar">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className={railButton}
            >
              <PanelLeftOpen className={railIcon} />
            </button>
          </RailTip>
        )}
        <RailTip label="Settings">
          <Link to="/settings" onClick={onNavigate} aria-label="Settings" className={railButton}>
            <Settings className={cn(railIcon, "group-hover:rotate-45")} />
          </Link>
        </RailTip>
        <RailTip label="Sign out">
          <button type="button" onClick={signOut} aria-label="Sign out" className={railButton}>
            <LogOut className={railIcon} />
          </button>
        </RailTip>
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Shared conversation row renderer                                  */
  /* ---------------------------------------------------------------- */
  const renderItem = (c: Conversation) => {
    const active = params.id === c.id;
    return (
      <div
        key={c.id}
        className={cn(
          "group relative flex items-center rounded-xl transition-[background-color,box-shadow] duration-200",
          active
            ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.04),0_0_0_1px_rgb(var(--primary-rgb)/0.16)]"
            : "hover:bg-sidebar-accent/60",
        )}
      >
        {active && (
          <span
            className="nav-indicator pointer-events-none absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-linear-to-b from-primary-glow to-primary shadow-[0_0_10px_rgb(var(--primary-rgb)/0.85)]"
            aria-hidden="true"
          />
        )}
        {renaming === c.id ? (
          <form
            className="flex-1 p-1"
            onSubmit={(e) => {
              e.preventDefault();
              const t = renameVal.trim().slice(0, 80);
              if (t) update(c.id, { title: t });
              setRenaming(null);
            }}
          >
            <Input
              autoFocus
              value={renameVal}
              onChange={(e) => setRenameVal(e.target.value)}
              onBlur={() => setRenaming(null)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setRenaming(null);
              }}
              maxLength={80}
              className="h-8 rounded-lg text-sm"
              aria-label="Chat title"
            />
          </form>
        ) : (
          <Link
            to="/chat/$id"
            params={{ id: c.id }}
            onClick={onNavigate}
            className="flex min-w-0 flex-1 items-center gap-2 px-3.5 py-2.5 text-[13.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
          >
            {c.pinned && <Pin className="h-3 w-3 shrink-0 text-primary-glow" aria-label="Pinned" />}
            <span
              className={cn(
                "truncate",
                active ? "font-semibold text-sidebar-foreground" : "text-sidebar-foreground/85",
              )}
            >
              {c.title}
            </span>
          </Link>
        )}
        {renaming !== c.id && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "mr-1 rounded-lg p-1.5 text-muted-foreground transition-[opacity,color,background-color] duration-200 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:group-focus-within:opacity-100 md:group-hover:opacity-100",
                active ? "opacity-100" : "opacity-100 md:opacity-0",
              )}
              aria-label="Chat options"
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onClick={() => update(c.id, { pinned: !c.pinned })}>
                {c.pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
                {c.pinned ? "Unpin" : "Pin"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setRenameVal(c.title);
                  setRenaming(c.id);
                }}
              >
                <Pencil className="mr-2 h-4 w-4" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => setDeleting(c.id)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    );
  };

  return (
    <div className="sidebar-surface flex h-full min-h-0 flex-col text-sidebar-foreground">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
        <Link
          to="/chat"
          onClick={onNavigate}
          className="min-w-0 rounded-lg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <DestroWordmark />
        </Link>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-[color,background-color,transform] duration-200 hover:bg-sidebar-accent hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="space-y-2.5 px-3 pb-3">
        <Button asChild className="h-10 w-full justify-start rounded-xl px-3.5">
          <Link to="/chat" onClick={onNavigate}>
            <Plus className="mr-2 h-4 w-4 transition-transform duration-200 group-hover:rotate-90" />
            New chat
          </Link>
        </Button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
            className="h-10 rounded-xl border-sidebar-border bg-surface/60 pl-9 pr-16 text-sm"
          />
          {q ? (
            <button
              type="button"
              onClick={() => {
                setQ("");
                searchRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 items-center gap-1 sm:flex">
              <kbd className="rounded-md border border-border bg-card/70 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-muted-foreground">
                Ctrl
              </kbd>
              <kbd className="rounded-md border border-border bg-card/70 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-muted-foreground">
                K
              </kbd>
            </span>
          )}
        </div>
      </div>

      <div className="px-3 pb-3">
        <Link to="/agent" onClick={onNavigate}
          className="group mb-2 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-surface/50 px-3.5 py-2.5 text-[13px] font-medium hover:bg-sidebar-accent">
          <Telescope className="h-4 w-4 text-primary-glow" /> Browsing Agent
        </Link>
        <Link to="/school" onClick={onNavigate}
          className="group mb-2 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-surface/50 px-3.5 py-2.5 text-[13px] font-medium hover:bg-sidebar-accent">
          <BookOpen className="h-4 w-4 text-primary-glow" /> School Mode
        </Link>
        <Link
          to="/research"
          onClick={onNavigate}
          className="group flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-surface/50 px-3.5 py-2.5 text-[13px] font-medium text-sidebar-foreground/90 transition-[background-color,border-color] duration-200 hover:border-primary/40 hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Telescope className="h-4 w-4 text-primary-glow transition-transform duration-200 group-hover:scale-110" />
          Research
          <span className="ml-auto rounded-full bg-primary/15 px-1.5 py-px text-[10px] font-semibold text-primary-glow">
            LIVE
          </span>
        </Link>
        <Link
          to="/research"
          onClick={onNavigate}
          className="group mt-2 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-surface/50 px-3.5 py-2.5 text-[13px] font-medium text-sidebar-foreground/90 transition-[background-color,border-color] duration-200 hover:border-primary/40 hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search className="h-4 w-4 shrink-0 text-primary-glow transition-transform duration-200 group-hover:scale-110" />
          Destro Search
        </Link>
        <Link
          to="/study"
          onClick={onNavigate}
          className="group mt-2 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-surface/50 px-3.5 py-2.5 text-[13px] font-medium text-sidebar-foreground/90 transition-[background-color,border-color] duration-200 hover:border-primary/40 hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BookOpen className="h-4 w-4 shrink-0 text-primary-glow transition-transform duration-200 group-hover:scale-110" />
          Study Mode
        </Link>
        <Link
          to="/projects"
          onClick={onNavigate}
          className="group mt-2 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-surface/50 px-3.5 py-2.5 text-[13px] font-medium text-sidebar-foreground/90 transition-[background-color,border-color] duration-200 hover:border-primary/40 hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <FolderKanban className="h-4 w-4 shrink-0 text-primary-glow transition-transform duration-200 group-hover:scale-110" />
          Projects
        </Link>
        <Link
          to="/images"
          onClick={onNavigate}
          className="group mt-2 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-surface/50 px-3.5 py-2.5 text-[13px] font-medium text-sidebar-foreground/90 transition-[background-color,border-color] duration-200 hover:border-primary/40 hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ImagePlus className="h-4 w-4 shrink-0 text-primary-glow transition-transform duration-200 group-hover:scale-110" />
          Image Studio
        </Link>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-2" aria-label="Conversations">
        {isLoading && (
          <div className="space-y-1.5 px-1 pt-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-9 rounded-xl" style={{ opacity: 1 - i * 0.12 }} />
            ))}
          </div>
        )}
        {error && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            Couldn't load chats.
          </p>
        )}
        {!isLoading && !error && filtered.length === 0 && (
          <div className="animate-fade-up flex flex-col items-center gap-2 px-3 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-surface/70 text-muted-foreground">
              {searching ? <SearchX className="h-5 w-5" /> : <MessagesSquare className="h-5 w-5" />}
            </span>
            <p className="text-sm font-medium text-sidebar-foreground">
              {searching ? "No chats match" : "No chats yet"}
            </p>
            <p className="max-w-[190px] text-xs leading-relaxed text-muted-foreground">
              {searching ? (
                <>
                  Nothing found for “{q.trim()}”. Try a different word.{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setQ("");
                      searchRef.current?.focus();
                    }}
                    className="font-semibold text-primary-glow underline-offset-2 hover:underline"
                  >
                    Clear search
                  </button>
                </>
              ) : (
                "Start a new chat and it will show up here."
              )}
            </p>
          </div>
        )}
        {!isLoading && !error && searching && filtered.length > 0 && (
          <div>
            <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Results · {filtered.length}
            </p>
            <div className="space-y-0.5">{filtered.map(renderItem)}</div>
          </div>
        )}
        {!isLoading && !error && !searching && filtered.length > 0 && (
          <>
            {pinnedChats.length > 0 && (
              <SidebarSection
                label="Pinned"
                count={pinnedChats.length}
                open={sections.pinned}
                onToggle={() => toggleSection("pinned")}
              >
                {pinnedChats.map(renderItem)}
              </SidebarSection>
            )}
            {recentChats.length > 0 && (
              <SidebarSection
                label="Recent"
                count={recentChats.length}
                open={sections.recent}
                onToggle={() => toggleSection("recent")}
              >
                {recentChats.map(renderItem)}
              </SidebarSection>
            )}
            {filtered.length > 0 && (
              <SidebarSection
                label="Destro Search"
                count={filtered.length}
                open={sections.search}
                onToggle={() => toggleSection("search")}
              >
                {filtered.map(renderItem)}
              </SidebarSection>
            )}
          </>
        )}
      </nav>

      <div className="space-y-0.5 border-t border-sidebar-border p-2.5">
        <Link
          to="/settings"
          onClick={onNavigate}
          className="group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-sidebar-foreground/85 transition-colors duration-200 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Settings className="h-4 w-4 text-muted-foreground transition-[transform,color] duration-300 group-hover:rotate-45 group-hover:scale-110 group-hover:text-primary-glow" />
          Settings
        </Link>
        <button
          type="button"
          onClick={signOut}
          className="group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-sidebar-foreground/85 transition-colors duration-200 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LogOut className="h-4 w-4 text-muted-foreground transition-[transform,color] duration-200 group-hover:scale-110 group-hover:text-primary-glow" />
          Sign out
        </button>
        <p className="px-3 pt-2 text-[11px] text-muted-foreground/80">
          Powered by Nexora Techs Dev
        </p>
      </div>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription>
              All of its messages will be removed for good.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-none border-0 bg-destructive text-destructive-foreground shadow-[0_8px_24px_-10px_rgb(239_68_68/0.7)] hover:bg-destructive/90"
              onClick={() => deleting && remove(deleting)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
