import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { LogOut, MoreHorizontal, Pin, PinOff, Pencil, Plus, Search, Settings, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { conversationsQuery } from "@/lib/queries";
import { DestroWordmark } from "@/components/destro-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export function ChatSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { id?: string };
  const { data, isLoading, error } = useQuery(conversationsQuery);
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((c) => !term || c.title.toLowerCase().includes(term));
  }, [data, q]);

  async function update(id: string, patch: { title?: string; pinned?: boolean }) {
    const { error } = await supabase.from("conversations").update(patch).eq("id", id);
    if (error) { toast.error("Couldn't update that chat."); return; }
    qc.invalidateQueries({ queryKey: ["conversations"] });
  }

  async function remove(id: string) {
    const { error } = await supabase.from("conversations").delete().eq("id", id);
    setDeleting(null);
    if (error) { toast.error("Couldn't delete that chat."); return; }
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

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between p-4">
        <Link to="/chat" onClick={onNavigate}><DestroWordmark /></Link>
      </div>
      <div className="space-y-2 px-3">
        <Button asChild className="w-full justify-start bg-ember hover:opacity-90">
          <Link to="/chat" onClick={onNavigate}><Plus className="mr-2 h-4 w-4" />New chat</Link>
        </Button>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats  (Ctrl+K)" aria-label="Search chats" className="pl-8" />
        </div>
      </div>
      <nav className="mt-3 flex-1 overflow-y-auto px-2 pb-2" aria-label="Conversations">
        {isLoading && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="mx-1 my-1.5 h-8" />)}
        {error && <p className="p-3 text-sm text-destructive">Couldn't load chats.</p>}
        {!isLoading && filtered.length === 0 && (
          <p className="p-3 text-sm text-muted-foreground">{q ? "No chats match." : "No chats yet. Start one!"}</p>
        )}
        {filtered.map((c) => (
          <div key={c.id} className={`group flex items-center rounded-lg ${params.id === c.id ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/60"}`}>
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
                <Input autoFocus value={renameVal} onChange={(e) => setRenameVal(e.target.value)} onBlur={() => setRenaming(null)} className="h-7" aria-label="Chat title" />
              </form>
            ) : (
              <Link to="/chat/$id" params={{ id: c.id }} onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-1.5 px-3 py-2 text-sm">
                {c.pinned && <Pin className="h-3 w-3 shrink-0 text-primary" />}
                <span className="truncate">{c.title}</span>
              </Link>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger className="mr-1 rounded p-1 text-muted-foreground opacity-0 hover:text-foreground focus:opacity-100 group-hover:opacity-100" aria-label="Chat options">
                <MoreHorizontal className="h-4 w-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => update(c.id, { pinned: !c.pinned })}>
                  {c.pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}{c.pinned ? "Unpin" : "Pin"}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => { setRenameVal(c.title); setRenaming(c.id); }}>
                  <Pencil className="mr-2 h-4 w-4" />Rename
                </DropdownMenuItem>
                <DropdownMenuItem className="text-destructive" onClick={() => setDeleting(c.id)}>
                  <Trash2 className="mr-2 h-4 w-4" />Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
      </nav>
      <div className="border-t border-sidebar-border p-2">
        <Link to="/settings" onClick={onNavigate} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-sidebar-accent">
          <Settings className="h-4 w-4" />Settings
        </Link>
        <button onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-sidebar-accent">
          <LogOut className="h-4 w-4" />Sign out
        </button>
        <p className="px-3 pt-2 text-[11px] text-muted-foreground">Powered by Nexora Techs Dev</p>
      </div>
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription>All of its messages will be removed for good.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove(deleting)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
