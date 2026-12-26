/**
 * Projects: named workspaces that group conversations and carry shared
 * instructions injected into every chat in the project.
 *
 * Storage is local-first, keyed by the signed-in user's id, so projects work
 * on this device today without new database tables. A matching `projects`
 * table + `conversations.project_id` column is included in migration 0005
 * for server-side sync when applied via Lovable; the local store remains a
 * faithful cache either way (ids/scope are per-account).
 */

export type Project = {
  id: string;
  name: string;
  instructions: string;
  created_at: string;
  updated_at: string;
};

function projectsKey(userId: string): string {
  return `destro-projects:${userId}`;
}
function assignmentsKey(userId: string): string {
  return `destro-project-assignments:${userId}`;
}

export function parseProjects(raw: string | null): Project[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is Project =>
        typeof p === "object" &&
        p !== null &&
        typeof (p as Project).id === "string" &&
        typeof (p as Project).name === "string",
    );
  } catch {
    return [];
  }
}

export function parseAssignments(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable — projects live for this session only */
  }
}

export function makeProjectId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadProjects(userId: string): Project[] {
  return parseProjects(storageGet(projectsKey(userId))).sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
}

export function saveProjects(userId: string, projects: Project[]): void {
  storageSet(projectsKey(userId), JSON.stringify(projects));
}

export function createProject(input: { name: string; instructions: string }): Project {
  const now = new Date().toISOString();
  return {
    id: makeProjectId(),
    name: input.name.trim().slice(0, 80) || "Untitled project",
    instructions: input.instructions.trim().slice(0, 4000),
    created_at: now,
    updated_at: now,
  };
}

export function loadAssignments(userId: string): Record<string, string> {
  return parseAssignments(storageGet(assignmentsKey(userId)));
}

export function setAssignment(
  userId: string,
  conversationId: string,
  projectId: string | null,
): void {
  const map = loadAssignments(userId);
  if (projectId) map[conversationId] = projectId;
  else delete map[conversationId];
  storageSet(assignmentsKey(userId), JSON.stringify(map));
}

/**
 * Project instructions to inject into a chat, if the conversation belongs to
 * a project. Returns undefined when there is nothing to inject.
 */
export function projectContextForConversation(
  userId: string,
  conversationId: string,
): string | undefined {
  const projectId = loadAssignments(userId)[conversationId];
  if (!projectId) return undefined;
  const project = loadProjects(userId).find((p) => p.id === projectId);
  const instructions = project?.instructions.trim();
  if (!project || !instructions) return undefined;
  return `Project: ${project.name}\n${instructions.slice(0, 4000)}`;
}
