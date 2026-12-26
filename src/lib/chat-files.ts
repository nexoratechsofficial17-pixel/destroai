export const MAX_CHAT_ATTACHMENTS = 3;
export const MAX_CHAT_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_CHAT_TOTAL_BYTES = 12 * 1024 * 1024;

export const CHAT_FILE_TYPES = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
} as const;

export type ChatFileType = keyof typeof CHAT_FILE_TYPES;

export type ChatAttachmentRef = {
  path: string;
  name: string;
  type: ChatFileType;
  size: number;
};

export type ChatFileCandidate = Pick<File, "name" | "type" | "size">;

export function validateChatFiles(files: readonly ChatFileCandidate[]): string | null {
  if (files.length > MAX_CHAT_ATTACHMENTS) return `Choose up to ${MAX_CHAT_ATTACHMENTS} files.`;
  let total = 0;
  for (const file of files) {
    if (!(file.type in CHAT_FILE_TYPES)) return "Use a PDF, JPG, PNG, or WebP file.";
    if (!Number.isFinite(file.size) || file.size <= 0) return "That file is empty or unreadable.";
    if (file.size > MAX_CHAT_FILE_BYTES) return "Each file must be 8 MB or smaller.";
    total += file.size;
  }
  if (total > MAX_CHAT_TOTAL_BYTES) return "Attachments must total 12 MB or less.";
  return null;
}

export function sanitizeUploadFilename(name: string): string {
  const cleaned = name
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(-100);
  return cleaned || "attachment";
}

export function isChatAttachmentRef(value: unknown, userId: string): value is ChatAttachmentRef {
  if (!value || typeof value !== "object") return false;
  const ref = value as Record<string, unknown>;
  if (
    typeof ref["path"] !== "string" ||
    typeof ref["name"] !== "string" ||
    typeof ref["type"] !== "string" ||
    typeof ref["size"] !== "number"
  )
    return false;
  if (!(ref["type"] in CHAT_FILE_TYPES) || ref["size"] <= 0 || ref["size"] > MAX_CHAT_FILE_BYTES)
    return false;
  if (ref["name"].length > 120 || ref["name"].includes("/") || ref["name"].includes("\\"))
    return false;
  const prefix = `${userId}/`;
  if (!ref["path"].startsWith(prefix)) return false;
  const leaf = ref["path"].slice(prefix.length);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-.+$/i.test(leaf);
}

export function hasExpectedFileSignature(type: ChatFileType, bytes: Uint8Array): boolean {
  if (type === "application/pdf") return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  if (type === "image/png")
    return [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v);
  if (type === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === "image/webp")
    return (
      new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
    );
  return false;
}
