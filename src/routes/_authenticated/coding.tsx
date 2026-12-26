import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Code2,
  Download,
  FilePlus2,
  FolderPlus,
  MessageSquare,
  Play,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  createCodeProject,
  hasWebPreview,
  languageForPath,
  loadCodeProjects,
  saveCodeProjects,
  type CodeProject,
} from "@/lib/code-workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const Editor = lazy(() => import("@monaco-editor/react"));
const CodingPreview = lazy(() =>
  import("@/components/coding-preview").then((m) => ({ default: m.CodingPreview })),
);

export const Route = createFileRoute("/_authenticated/coding")({
  head: () => ({
    meta: [
      { title: "Coding — Destro AI" },
      {
        name: "description",
        content: "Write, preview and generate code with Destro AI — Monaco editor and live web preview.",
      },
    ],
  }),
  component: CodingPage,
});

function EditorFallback() {
  return (
    <div className="flex h-[480px] items-center justify-center rounded-xl border border-border bg-[#0a1428] text-sm text-muted-foreground">
      Loading editor…
    </div>
  );
}

function CodingPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [uid, setUid] = useState<string | null>(null);
  const [projects, setProjects] = useState<CodeProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState("");
  const [newFileName, setNewFileName] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      const id = data.user?.id ?? null;
      setUid(id);
      if (id) {
        const loaded = loadCodeProjects(id);
        setProjects(loaded);
        const first = loaded[0];
        if (first) {
          setActiveProjectId(first.id);
          setActivePath(first.files[0]?.path ?? null);
        }
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const project = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId],
  );
  const activeFile = useMemo(
    () => project?.files.find((f) => f.path === activePath) ?? null,
    [project, activePath],
  );

  function persist(next: CodeProject[]) {
    setProjects(next);
    if (!uid) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveCodeProjects(uid, next), 300);
  }

  function updateActiveProject(mutator: (p: CodeProject) => CodeProject) {
    if (!project) return;
    persist(
      projects.map((p) =>
        p.id === project.id ? { ...mutator(p), updated_at: new Date().toISOString() } : p,
      ),
    );
  }

  function createProject(e: React.FormEvent) {
    e.preventDefault();
    const proj = createCodeProject(newProjectName);
    persist([...projects, proj]);
    setActiveProjectId(proj.id);
    setActivePath(proj.files[0]?.path ?? null);
    setNewProjectName("");
    toast.success("Coding project created");
  }

  function deleteProject() {
    if (!project) return;
    const next = projects.filter((p) => p.id !== project.id);
    persist(next);
    const first = next[0] ?? null;
    setActiveProjectId(first?.id ?? null);
    setActivePath(first?.files[0]?.path ?? null);
    toast.success("Project deleted");
  }

  function addFile(e: React.FormEvent) {
    e.preventDefault();
    const path = newFileName.trim().replace(/^\//, "");
    if (!project || !path) return;
    if (project.files.some((f) => f.path === path)) {
      toast.error("A file with that name already exists.");
      return;
    }
    updateActiveProject((p) => ({ ...p, files: [...p.files, { path, content: "" }] }));
    setActivePath(path);
    setNewFileName("");
  }

  function deleteFile(path: string) {
    if (!project) return;
    const files = project.files.filter((f) => f.path !== path);
    updateActiveProject((p) => ({ ...p, files }));
    if (activePath === path) setActivePath(files[0]?.path ?? null);
  }

  function onEditorChange(value: string | undefined) {
    if (!project || !activeFile || value === undefined) return;
    updateActiveProject((p) => ({
      ...p,
      files: p.files.map((f) => (f.path === activeFile.path ? { ...f, content: value } : f)),
    }));
  }

  async function generateWithAi() {
    const prompt = aiPrompt.trim();
    if (!prompt || !activeFile || generating) return;
    setGenerating(true);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session expired. Please sign in again.");
      const res = await fetch("/api/codegen", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          prompt,
          language: languageForPath(activeFile.path),
          fileName: activeFile.path,
          currentCode: activeFile.content,
        }),
      });
      const payload = (await res.json().catch(() => null)) as { code?: string; error?: string } | null;
      if (!res.ok || !payload?.code) {
        throw new Error(payload?.error ?? "Code generation failed. Please try again.");
      }
      updateActiveProject((p) => ({
        ...p,
        files: p.files.map((f) =>
          f.path === activeFile.path ? { ...f, content: payload.code! } : f,
        ),
      }));
      setAiPrompt("");
      toast.success("Code generated — previous content in this file was replaced");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Code generation failed. Please try again.");
    } finally {
      setGenerating(false);
    }
  }

  async function askDestro() {
    if (!uid || !activeFile) return;
    const { data, error } = await supabase
      .from("conversations")
      .insert({ user_id: uid, model: "balanced" })
      .select("id")
      .single();
    if (error || !data) {
      toast.error("Couldn't start a chat. Please try again.");
      return;
    }
    const question = aiPrompt.trim() || "Explain this code, check for bugs, and suggest improvements.";
    try {
      sessionStorage.setItem(
        `destro-pending:${data.id}`,
        JSON.stringify({
          text: `Help me with this file (${activeFile.path}):\n\n${activeFile.content}\n\n${question}`,
          model: "balanced",
        }),
      );
    } catch {
      /* storage unavailable — still open the chat */
    }
    qc.invalidateQueries({ queryKey: ["conversations"] });
    await navigate({ to: "/chat/$id", params: { id: data.id } });
  }

  async function exportZip() {
    if (!project) return;
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    for (const f of project.files) zip.file(f.path, f.content);
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.name.replace(/[^\w-]+/g, "-").toLowerCase() || "destro-code"}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadActiveFile() {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile.path.split("/").pop() ?? "file.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!uid) {
    return (
      <div className="flex flex-1 items-center justify-center px-4">
        <p className="text-sm text-muted-foreground">Loading your coding workspace…</p>
      </div>
    );
  }

  return (
    <div className="animate-page-enter min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-6xl">
        <Link
          to="/chat"
          className="group inline-flex items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
          Back to chats
        </Link>

        <div className="animate-fade-up mt-5 flex items-start gap-3">
          <span className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary-glow">
            <Code2 className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
              Coding
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Multi-file projects with a Monaco editor, live HTML/CSS/JS preview and console,
              AI generation, and one-click help in chat. Web previews run safely in the browser;
              other languages are edited and generated here, not executed server-side.
            </p>
          </div>
        </div>

        <div className="mt-7 grid gap-5 lg:grid-cols-[280px_1fr]">
          {/* Explorer */}
          <aside className="glass-card h-fit rounded-2xl p-4" aria-label="Coding projects and files">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Projects
            </h2>
            <div className="mt-2 space-y-1">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setActiveProjectId(p.id);
                    setActivePath(p.files[0]?.path ?? null);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    p.id === activeProjectId
                      ? "bg-primary/15 font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                  )}
                >
                  <span className="truncate">{p.name}</span>
                  <span className="text-[11px] tabular-nums">{p.files.length}</span>
                </button>
              ))}
              {projects.length === 0 && (
                <p className="px-1 py-2 text-xs text-muted-foreground">No projects yet.</p>
              )}
            </div>
            <form onSubmit={createProject} className="mt-3 flex gap-1.5">
              <Input
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="New project name"
                aria-label="New project name"
                className="h-9"
              />
              <Button type="submit" size="sm" className="shrink-0 gap-1" disabled={!newProjectName.trim()}>
                <FolderPlus className="h-4 w-4" /> New
              </Button>
            </form>

            {project && (
              <>
                <h2 className="mt-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Files
                </h2>
                <div className="mt-2 space-y-1">
                  {project.files.map((f) => (
                    <div
                      key={f.path}
                      className={cn(
                        "group flex items-center gap-1 rounded-lg px-2.5 py-1.5",
                        f.path === activePath ? "bg-primary/15" : "hover:bg-accent/50",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setActivePath(f.path)}
                        className="min-w-0 flex-1 truncate text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className={f.path === activePath ? "font-semibold text-foreground" : "text-muted-foreground"}>
                          {f.path}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${f.path}`}
                        onClick={() => deleteFile(f.path)}
                        className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {project.files.length === 0 && (
                    <p className="px-1 py-2 text-xs text-muted-foreground">No files — add one below.</p>
                  )}
                </div>
                <form onSubmit={addFile} className="mt-3 flex gap-1.5">
                  <Input
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="new-file.ts"
                    aria-label="New file name"
                    className="h-9"
                  />
                  <Button type="submit" size="sm" variant="outline" className="shrink-0 gap-1" disabled={!newFileName.trim()}>
                    <FilePlus2 className="h-4 w-4" /> Add
                  </Button>
                </form>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant="outline" onClick={() => void exportZip()} className="gap-1.5">
                    <Download className="h-3.5 w-3.5" /> Export ZIP
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={deleteProject} className="gap-1.5 text-destructive hover:text-destructive">
                    <Trash2 className="h-3.5 w-3.5" /> Delete project
                  </Button>
                </div>
              </>
            )}
          </aside>

          {/* Editor + AI + preview */}
          <div className="min-w-0">
            {project && activeFile ? (
              <>
                <div className="overflow-hidden rounded-xl border border-border">
                  <Suspense fallback={<EditorFallback />}>
                    <Editor
                      height="480px"
                      language={languageForPath(activeFile.path)}
                      value={activeFile.content}
                      theme="vs-dark"
                      onChange={onEditorChange}
                      options={{
                        minimap: { enabled: false },
                        fontSize: 13,
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                      }}
                    />
                  </Suspense>
                </div>

                <section className="glass-card mt-4 rounded-2xl p-4" aria-label="AI coding help">
                  <Label htmlFor="ai-code-prompt" className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Ask AI about {activeFile.path}
                  </Label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input
                      id="ai-code-prompt"
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="e.g. Add form validation and a success message"
                      className="min-w-[220px] flex-1"
                      disabled={generating}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) void generateWithAi();
                      }}
                    />
                    <Button
                      type="button"
                      onClick={() => void generateWithAi()}
                      disabled={generating || !aiPrompt.trim()}
                      className="btn-gradient gap-1.5"
                    >
                      <Sparkles className="h-4 w-4" /> {generating ? "Generating…" : "Generate code"}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => void askDestro()} className="gap-1.5">
                      <MessageSquare className="h-4 w-4" /> Ask Destro
                    </Button>
                    <Button type="button" variant="ghost" onClick={downloadActiveFile} className="gap-1.5">
                      <Download className="h-4 w-4" /> Download file
                    </Button>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                    Generate replaces this file’s contents with AI-written code. Ask Destro opens a
                    chat with the current file attached for explanation/debugging instead.
                  </p>
                </section>

                {hasWebPreview(project.files) && (
                  <section className="mt-4" aria-label="Live web preview">
                    <h2 className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      <Play className="h-3.5 w-3.5 text-primary-glow" /> Live preview
                    </h2>
                    <Suspense
                      fallback={
                        <div className="flex h-[320px] items-center justify-center rounded-xl border border-border text-sm text-muted-foreground">
                          Loading preview…
                        </div>
                      }
                    >
                      <CodingPreview files={project.files} />
                    </Suspense>
                  </section>
                )}
              </>
            ) : (
              <div className="glass-card flex h-[320px] items-center justify-center rounded-2xl p-6 text-center">
                <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                  Create a project on the left to start coding. New projects come with a starter
                  HTML/CSS/JS site you can preview live.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
