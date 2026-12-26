export type ChatAttachment = {
  id: string;
  name: string;
  size: number;
  content: string;
  /** Set for image attachments: a compressed JPEG data URL for the vision path. */
  imageDataUrl?: string;
};
export type ParsedAttachment = { name: string; content: string };

export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 64 * 1024;

const TEXT_EXTENSIONS = new Set([
  "txt",
  "text",
  "md",
  "markdown",
  "mdx",
  "csv",
  "tsv",
  "json",
  "jsonl",
  "yaml",
  "yml",
  "toml",
  "ini",
  "xml",
  "html",
  "htm",
  "css",
  "scss",
  "less",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "py",
  "java",
  "kt",
  "c",
  "h",
  "cpp",
  "hpp",
  "cs",
  "go",
  "rs",
  "rb",
  "php",
  "swift",
  "sh",
  "bash",
  "zsh",
  "ps1",
  "sql",
  "graphql",
  "gql",
  "env",
  "log",
  "conf",
  "cfg",
  "srt",
  "vtt",
]);
const TEXT_MIME_TYPES = new Set([
  "application/json",
  "application/xml",
  "application/javascript",
  "application/typescript",
  "application/x-yaml",
  "application/yaml",
  "application/x-sh",
  "application/sql",
]);

const ATTACHMENT_BLOCK = /<!--destro:attach name="([^"]*)"-->([\s\S]*?)<!--\/destro:attach-->/g;

/** Embedded image: name, mime and base64 payload (no size/line breaks inside data). */
export const IMAGE_BLOCK =
  /<!--destro:image name="([^"]*)" mime="([^"]*)" data="data:([^;,]+);base64,([A-Za-z0-9+/=]+)"-->/g;

export type EmbeddedImage = { name: string; mime: string; data: string };

/** Extract embedded images (order preserved) from a composed message. */
export function extractEmbeddedImages(content: string): EmbeddedImage[] {
  const images: EmbeddedImage[] = [];
  for (const m of content.matchAll(IMAGE_BLOCK)) {
    images.push({ name: m[1] ?? "image", mime: m[2] ?? m[3] ?? "image/jpeg", data: m[4] ?? "" });
  }
  return images;
}

/**
 * Replace embedded image payloads with a short placeholder. Used before a
 * message is persisted to history (payloads would bloat every later load)
 * and before sending to text-only providers.
 */
export function stripImageData(content: string): string {
  return content.replace(IMAGE_BLOCK, (_m, name: string) => `[Attached image: ${name}]`);
}

/** Message length counting only text — image payloads don't count toward the character limit. */
export function textLengthExcludingImages(content: string): number {
  return stripImageData(content).length;
}

/** True when the file looks like readable text (by MIME type or extension). */
export function isSupportedTextFile(file: { name: string; type: string }): boolean {
  if (file.type && (file.type.startsWith("text/") || TEXT_MIME_TYPES.has(file.type))) return true;
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  return file.name.includes(".") && TEXT_EXTENSIONS.has(ext);
}

function sanitizeName(name: string): string {
  const cleaned = name
    .replace(/["<>\r\n]/g, "_")
    .trim()
    .slice(0, 120);
  return cleaned || "attachment";
}

function escapeBlockMarkers(content: string): string {
  return content.replace(/<!--\s*(\/?)destro:attach/gi, "<\u200b!--$1destro:attach");
}

/**
 * Embeds attachments inside the outgoing message as marked blocks so the AI
 * receives their full contents, then appends the user's own text.
 */
export function formatMessageWithAttachments(
  text: string,
  attachments: Pick<ChatAttachment, "name" | "content" | "imageDataUrl">[],
): string {
  const trimmed = text.trim();
  if (!attachments.length) return trimmed;
  const blocks = attachments.map((a) => {
    if (a.imageDataUrl) {
      const parsed = a.imageDataUrl.match(/^data:([^;,]+);base64,([\s\S]*)$/);
      if (parsed) {
        return `<!--destro:image name="${sanitizeName(a.name)}" mime="${parsed[1]}" data="data:${parsed[1]};base64,${parsed[2]}"-->`;
      }
    }
    return `<!--destro:attach name="${sanitizeName(a.name)}"-->${escapeBlockMarkers(a.content)}<!--/destro:attach-->`;
  });
  return [blocks.join("\n\n"), trimmed].filter(Boolean).join("\n\n");
}

/** Splits a stored message back into the user's text and any embedded attachments. */
export function parseMessageAttachments(content: string): {
  text: string;
  attachments: ParsedAttachment[];
} {
  const attachments: ParsedAttachment[] = [];
  let stripped = content.replace(IMAGE_BLOCK, (_match, name: string) => {
    attachments.push({ name, content: "[Image attachment]" });
    return "";
  });
  stripped = stripped.replace(ATTACHMENT_BLOCK, (_match, name: string, body: string) => {
    attachments.push({ name, content: body });
    return "";
  });
  return { text: stripped.replace(/\n{3,}/g, "\n\n").trim(), attachments };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
