import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, FolderKanban, MessageSquare, Plus, Search, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { conversationsQuery } from "@/lib/queries";
import {
  createProject,
  loadAssignments,
  loadProjects,
  saveProjects,
  setAssignment,
  type Project,
} from "@/lib/projects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/projects")({
  head: () => ({
    meta: [
      { title: "Projects — Destro AI" },
      {
        name: "description",
        content: "Organise chats into projects with shared instructions and context.",
      },
    ],
  }),
  component: ProjectsPage,
});

const NONE = "__none__";

function ProjectsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [uid, setUid] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const { data: conversations } = useQuery(conversationsQuery);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      const id = data.user?.id ?? null;
      setUid(id);
      if (id) {
        setProjects(loadProjects(id));
        setAssignments(loadAssignments(id));
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const filteredConversations = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (conversations ?? []).filter((c) => !term || c.title.toLowerCase().includes(term));
  }, [conversations, search]);

  function persist(next: Project[]) {
    setProjects(next);
    if (uid) saveProjects(uid, next);
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!uid || !name.trim()) return;
    if (editingId) {
      persist(
        projects.map((p) =>
          p.id === editingId
            ? {
                ...p,
                name: name.trim().slice(0, 80),
                instructions: instructions.trim().slice(0, 4000),
                updated_at: new Date().toISOString(),
              }
            : p,
        ),
      );
      toast.success("Project updated");
    } else {
      persist([...projects, createProject({ name, instructions })]);
      toast.success("Project created");
    }
    setName("");
    setInstructions("");
    setEditingId(null);
  }

  function handleDelete(project: Project) {
    persist(projects.filter((p) => p.id !== project.id));
    if (uid) {
      // Unassign its conversations (local grouping map only).
      const nextAssignments = { ...assignments };
      for (const [convoId, pid] of Object.entries(nextAssignments)) {
        if (pid === project.id) delete nextAssignments[convoId];
      }
      setAssignments(nextAssignments);
      setAssignment(uid, "", null); // no-op guard, map rewritten below
      try {
        localStorage.setItem(`destro-project-assignments:${uid}`, JSON.stringify(nextAssignments));
      } catch {
        /* ignore */
      }
    }
    setConfirmDeleteId(null);
    if (editingId === project.id) {
      setEditingId(null);
      setName("");
      setInstructions("");
    }
    toast.success("Project deleted — its chats were kept, just ungrouped");
  }

  function assign(conversationId: string, value: string) {
    if (!uid) return;
    const projectId = value === NONE ? null : value;
    setAssignment(uid, conversationId, projectId);
    setAssignments(loadAssignments(uid));
  }

  async function newChatInProject(project: Project) {
    if (!uid) return;
    const { data, error } = await supabase
      .from("conversations")
      .insert({ user_id: uid, model: "balanced" })
      .select("id")
      .single();
    if (error || !data) {
      toast.error("Couldn't start a new chat. Please try again.");
      return;
    }
    setAssignment(uid, data.id, project.id);
    qc.invalidateQueries({ queryKey: ["conversations"] });
    await navigate({ to: "/chat/$id", params: { id: data.id } });
  }

  function startEdit(project: Project) {
    setEditingId(project.id);
    setName(project.name);
    setInstructions(project.instructions);
  }

  const projectGroups = useMemo(
    () =>
      projects.map((p) => ({
        project: p,
        chats: filteredConversations.filter((c) => assignments[c.id] === p.id),
      })),
    [projects, filteredConversations, assignments],
  );
  const unassigned = filteredConversations.filter((c) => !assignments[c.id]);

  if (!uid) {
    return (
      <div className="flex flex-1 items-center justify-center px-4">
        <p className="text-sm text-muted-foreground">Loading your projects…</p>
      </div>
    );
  }

  return (
    <div className="animate-page-enter min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-4xl">
        <Link
          to="/chat"
          className="group inline-flex items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
          Back to chats
        </Link>

        <div className="animate-fade-up mt-5 flex items-start gap-3">
          <span className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary-glow">
            <FolderKanban className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
              Projects
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Group related chats and give each project shared instructions. Every chat in a project
              starts with that context, so Destro stays on brief.
            </p>
          </div>
        </div>

        <section
          className="glass-card glow-border animate-fade-up delay-1 mt-7 rounded-2xl p-5 sm:p-6"
          aria-labelledby="new-project-heading"
        >
          <h2
            id="new-project-heading"
            className="font-display text-base font-semibold text-foreground"
          >
            {editingId ? "Edit project" : "New project"}
          </h2>
          <form onSubmit={handleCreate} className="mt-4 space-y-3">
            <div className="space-y-2">
              <Label htmlFor="project-name">Project name</Label>
              <Input
                id="project-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                placeholder="e.g. Job interview prep, Home renovation, Startup pitch"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-instructions">Project instructions</Label>
              <Textarea
                id="project-instructions"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                rows={3}
                maxLength={4000}
                placeholder="Context Destro should always use in this project's chats — goals, tone, background…"
                className="resize-none"
              />
              <p className="text-[11px] text-muted-foreground">
                {instructions.length.toLocaleString()} / 4,000
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={!name.trim()} className="btn-gradient gap-1.5">
                <Plus className="h-4 w-4" /> {editingId ? "Save project" : "Create project"}
              </Button>
              {editingId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingId(null);
                    setName("");
                    setInstructions("");
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </section>

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your chats in these projects…"
            aria-label="Search chats"
            className="h-10 rounded-xl pl-9"
          />
        </div>

        <div className="mt-6 space-y-6">
          {projectGroups.map(({ project, chats }) => (
            <section key={project.id} aria-label={project.name}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-semibold text-foreground">
                  {project.name}
                </h2>
                <span className="rounded-full border border-border bg-surface/70 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                  {chats.length} {chats.length === 1 ? "chat" : "chats"}
                </span>
                <div className="ml-auto flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void newChatInProject(project)}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> New chat
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => startEdit(project)}
                  >
                    Edit
                  </Button>
                  {confirmDeleteId === project.id ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => handleDelete(project)}
                    >
                      Confirm delete
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${project.name}`}
                      onClick={() => setConfirmDeleteId(project.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
              {project.instructions && (
                <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                  {project.instructions}
                </p>
              )}
              <div className="mt-3 space-y-2">
                {chats.map((c) => (
                  <ChatRow
                    key={c.id}
                    title={c.title}
                    conversationId={c.id}
                    projectId={project.id}
                    projects={projects}
                    onAssign={assign}
                  />
                ))}
                {chats.length === 0 && (
                  <p className="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
                    No chats here yet — start one above or assign an existing chat below.
                  </p>
                )}
              </div>
            </section>
          ))}

          <section aria-label="Ungrouped chats">
            <h2 className="font-display text-base font-semibold text-foreground">
              Ungrouped chats
            </h2>
            <div className="mt-3 space-y-2">
              {unassigned.map((c) => (
                <ChatRow
                  key={c.id}
                  title={c.title}
                  conversationId={c.id}
                  projectId={null}
                  projects={projects}
                  onAssign={assign}
                />
              ))}
              {unassigned.length === 0 && (
                <p className="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
                  Every chat is in a project.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function ChatRow({
  title,
  conversationId,
  projectId,
  projects,
  onAssign,
}: {
  title: string;
  conversationId: string;
  projectId: string | null;
  projects: Project[];
  onAssign: (conversationId: string, value: string) => void;
}) {
  return (
    <div className="hover-lift flex items-center gap-3 rounded-xl border border-border bg-card/70 px-4 py-2.5">
      <MessageSquare className="h-4 w-4 shrink-0 text-primary-glow" aria-hidden="true" />
      <Link
        to="/chat/$id"
        params={{ id: conversationId }}
        className="min-w-0 flex-1 truncate text-sm font-medium text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {title}
      </Link>
      <Select value={projectId ?? NONE} onValueChange={(v) => onAssign(conversationId, v)}>
        <SelectTrigger className="w-[160px] shrink-0" aria-label={`Project for ${title}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No project</SelectItem>
          {projects.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
