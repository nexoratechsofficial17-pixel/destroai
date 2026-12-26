/**
 * Coding Mode workspace store (local-first, per signed-in user).
 * Projects hold multiple text files; a matching `code_projects` table is
 * included in migration 0005 for server sync. Pure helpers are unit tested.
 */

export type CodeFile = { path: string; content: string };
export type CodeProject = {
  id: string;
  name: string;
  files: CodeFile[];
  created_at: string;
  updated_at: string;
};

const EXTENSION_LANGUAGES: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  java: "java",
  cpp: "cpp",
  c: "c",
  h: "cpp",
  hpp: "cpp",
  cs: "csharp",
  go: "go",
  rs: "rust",
  rb: "ruby",
  php: "php",
  html: "html",
  htm: "html",
  css: "css",
  scss: "scss",
  json: "json",
  md: "markdown",
  sql: "sql",
  sh: "shell",
  yaml: "yaml",
  yml: "yaml",
  xml: "xml",
};

/** Monaco language id for a file path (extension-based, defaults to plaintext). */
export function languageForPath(path: string): string {
  const ext = path.toLowerCase().split(".").pop() ?? "";
  return EXTENSION_LANGUAGES[ext] ?? "plaintext";
}

export const CODING_LANGUAGES = [
  { id: "html", label: "HTML / CSS / JS (web preview)" },
  { id: "typescript", label: "TypeScript" },
  { id: "javascript", label: "JavaScript" },
  { id: "python", label: "Python" },
  { id: "java", label: "Java" },
  { id: "cpp", label: "C++" },
] as const;

/**
 * Strip markdown code fences from an AI codegen reply: if the whole reply is
 * one fenced block, unwrap it; if fences are mixed with prose, take the
 * first fenced block; otherwise return the text as-is.
 */
export function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```[^\n]*\n([\s\S]*?)```/);
  if (fenced) return (fenced[1] ?? "").replace(/\n$/, "");
  return trimmed;
}

export function parseCodeProjects(raw: string | null): CodeProject[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((p): p is CodeProject => {
      if (typeof p !== "object" || p === null) return false;
      const proj = p as CodeProject;
      return (
        typeof proj.id === "string" &&
        typeof proj.name === "string" &&
        Array.isArray(proj.files) &&
        proj.files.every(
          (f) =>
            typeof f === "object" &&
            f !== null &&
            typeof (f as CodeFile).path === "string" &&
            typeof (f as CodeFile).content === "string",
        )
      );
    });
  } catch {
    return [];
  }
}

function workspaceKey(uid: string): string {
  return `destro-code-workspace:${uid}`;
}

export function makeCodeProjectId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `code-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const STARTER_FILES: CodeFile[] = [
  {
    path: "index.html",
    content: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Destro Coding</title>
    <link rel="stylesheet" href="/style.css" />
  </head>
  <body>
    <main>
      <h1>Hello from Destro Coding</h1>
      <p>Edit the files, or describe what you want and press <strong>Generate with AI</strong>.</p>
      <button id="btn">Click me</button>
      <p id="out"></p>
    </main>
    <script src="/script.js"><\/script>
  </body>
</html>
`,
  },
  {
    path: "style.css",
    content: `body {
  font-family: system-ui, sans-serif;
  background: #050810;
  color: #e2f4ff;
  display: grid;
  place-items: center;
  min-height: 100vh;
  margin: 0;
}
button {
  background: #1677ff;
  color: white;
  border: 0;
  border-radius: 999px;
  padding: 10px 20px;
  cursor: pointer;
}
`,
  },
  {
    path: "script.js",
    content: `document.getElementById("btn").addEventListener("click", () => {
  document.getElementById("out").textContent = "It works — live preview is running!";
  console.log("Button clicked from the coding workspace");
});
`,
  },
];

export function createCodeProject(name: string): CodeProject {
  const now = new Date().toISOString();
  return {
    id: makeCodeProjectId(),
    name: name.trim().slice(0, 80) || "Untitled project",
    files: STARTER_FILES.map((f) => ({ ...f })),
    created_at: now,
    updated_at: now,
  };
}

export function loadCodeProjects(uid: string): CodeProject[] {
  try {
    return parseCodeProjects(localStorage.getItem(workspaceKey(uid)));
  } catch {
    return [];
  }
}

export function saveCodeProjects(uid: string, projects: CodeProject[]): void {
  try {
    localStorage.setItem(workspaceKey(uid), JSON.stringify(projects));
  } catch {
    /* storage full/unavailable — workspace stays in memory for this session */
  }
}

/** Files in Sandpack path shape ({ "/index.html": { code } }) for the live preview. */
export function toSandpackFiles(
  files: CodeFile[],
): Record<string, { code: string }> {
  const out: Record<string, { code: string }> = {};
  for (const f of files) {
    out[f.path.startsWith("/") ? f.path : `/${f.path}`] = { code: f.content };
  }
  return out;
}

/** True when the project can run in the Sandpack web preview. */
export function hasWebPreview(files: CodeFile[]): boolean {
  return files.some((f) => f.path.toLowerCase().endsWith(".html"));
}
