/**
 * Document text extraction for chat attachments.
 *
 * Runs entirely in the browser: PDF (pdf.js, per-page with [Page N] markers),
 * DOCX (mammoth raw text), PPTX (JSZip slide XML → [Slide N] text),
 * XLSX (SheetJS → per-sheet CSV text) and plain text as before.
 * Images are prepared separately as compressed data URLs for the vision path
 * in the chat API (see prepareImageDataUrl).
 *
 * Heavy parsers are dynamically imported so the initial chat bundle stays lean.
 */
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export type DocumentKind = "pdf" | "docx" | "pptx" | "xlsx" | "text" | "image";

/** Original binary file limit for documents/images (extracted text is capped separately). */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
/** Cap on extracted text per file, so a few large documents still fit one message. */
export const MAX_EXTRACTED_CHARS = 200_000;

const IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

function extOf(name: string): string {
  return name.toLowerCase().split(".").pop() ?? "";
}

/** Classify an uploaded file for extraction. Returns null when unsupported. */
export function classifyDocument(file: { name: string; type: string }): DocumentKind | null {
  const ext = extOf(file.name);
  if (file.type.startsWith("image/")) return IMAGE_MIME_TYPES.has(file.type) ? "image" : null;
  if (ext === "pdf" || file.type === "application/pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (
    ext === "pptx" ||
    file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  )
    return "pptx";
  if (ext === "xlsx" || ext === "xls") return "xlsx";
  return "text";
}

const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (body.startsWith("#")) {
      const code = parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return XML_ENTITIES[body] ?? match;
  });
}

/**
 * Extract the visible text of one PPTX slide from its slide XML, paragraph by
 * paragraph (`<a:p>` blocks, `<a:t>` runs). Pure string work — unit tested.
 */
export function pptxSlideText(xml: string): string {
  const paragraphs: string[] = [];
  const paraRe = /<a:p[\s>][\s\S]*?<\/a:p>/g;
  let match: RegExpExecArray | null;
  while ((match = paraRe.exec(xml)) !== null) {
    const runs = [...match[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) =>
      decodeXmlEntities(m[1] ?? ""),
    );
    const line = runs.join(" ").replace(/\s+/g, " ").trim();
    if (line) paragraphs.push(line);
  }
  if (paragraphs.length) return paragraphs.join("\n");
  // Fallback: no paragraph wrappers found — take every text run.
  const runs = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) =>
    decodeXmlEntities(m[1] ?? ""),
  );
  return runs.join(" ").replace(/\s+/g, " ").trim();
}

function truncateExtracted(text: string): string {
  if (text.length <= MAX_EXTRACTED_CHARS) return text;
  return `${text.slice(0, MAX_EXTRACTED_CHARS)}\n[…extracted text truncated…]`;
}

async function extractPdfText(
  buffer: ArrayBuffer,
  onProgress?: (pct: number) => void,
): Promise<string> {
  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const pdf = await getDocument({ data: buffer }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(Math.round((i / pdf.numPages) * 100));
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let pageText = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      pageText += item.str;
      pageText += "hasEOL" in item && item.hasEOL ? "\n" : " ";
    }
    pages.push(`[Page ${i}]\n${pageText.trim()}`);
    page.cleanup();
  }
  return pages.join("\n\n");
}

/**
 * Extract DOCX body text from word/document.xml paragraphs (`<w:p>`) and
 * runs (`<w:t>`). Direct XML extraction keeps this dependency-light and
 * behaves identically in browser and test environments.
 */
export function docxParagraphText(xml: string): string {
  const paragraphs: string[] = [];
  for (const p of xml.matchAll(/<w:p[\s>][\s\S]*?<\/w:p>/g)) {
    const runs = [...p[0].matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) =>
      decodeXmlEntities(m[1] ?? ""),
    );
    const line = runs.join("").trim();
    if (line) paragraphs.push(line);
  }
  return paragraphs.join("\n");
}

async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) throw new Error("That DOCX file doesn't contain a readable document body.");
  return docxParagraphText(await docFile.async("string"));
}

async function extractPptxText(
  buffer: ArrayBuffer,
  onProgress?: (pct: number) => void,
): Promise<string> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml$/)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml$/)?.[1] ?? 0);
      return na - nb;
    });
  const slides: string[] = [];
  for (let i = 0; i < slidePaths.length; i++) {
    onProgress?.(Math.round(((i + 1) / Math.max(1, slidePaths.length)) * 100));
    const xml = await zip.file(slidePaths[i]!)!.async("string");
    const text = pptxSlideText(xml);
    slides.push(`[Slide ${i + 1}]\n${text}`);
  }
  return slides.join("\n\n");
}

async function extractXlsxText(buffer: ArrayBuffer): Promise<string> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheets: string[] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name]!;
    const csv = XLSX.utils.sheet_to_csv(sheet);
    sheets.push(`[Sheet: ${name}]\n${csv.trim()}`);
  }
  return sheets.join("\n\n");
}

/** Read a File as ArrayBuffer via FileReader (File.arrayBuffer() is missing in some older/jsdom environments). */
export function fileToArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      reader.result instanceof ArrayBuffer
        ? resolve(reader.result)
        : reject(new Error(`Couldn't read ${file.name}.`));
    reader.onerror = () => reject(new Error(`Couldn't read ${file.name}.`));
    reader.readAsArrayBuffer(file);
  });
}

/** Extract readable text from a document file (not images — see prepareImageDataUrl). */
export async function extractDocumentText(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{ kind: DocumentKind; text: string }> {
  const kind = classifyDocument(file);
  if (!kind || kind === "image")
    throw new Error(
      `Unsupported file type: ${file.name}. Attach PDF, DOCX, PPTX, XLSX, images or text/code files.`,
    );
  onProgress?.(5);
  const buffer = await fileToArrayBuffer(file);
  let text: string;
  switch (kind) {
    case "pdf":
      text = await extractPdfText(buffer, (pct) => onProgress?.(5 + Math.round(pct * 0.9)));
      break;
    case "docx":
      text = await extractDocxText(buffer);
      break;
    case "pptx":
      text = await extractPptxText(buffer, (pct) => onProgress?.(5 + Math.round(pct * 0.9)));
      break;
    case "xlsx":
      text = await extractXlsxText(buffer);
      break;
    default:
      text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  }
  onProgress?.(100);
  return { kind, text: truncateExtracted(text) };
}

/**
 * Prepare an image attachment for the vision path: downscale to max 1280px
 * and JPEG-encode under ~380KB of base64 so it fits comfortably in one
 * message payload. Returns a data URL.
 */
export async function prepareImageDataUrl(file: File): Promise<string> {
  if (typeof document === "undefined")
    throw new Error("Image preparation is only available in the browser.");
  const bitmap = await createImageBitmap(file).catch(() => null);
  let source: ImageBitmap | HTMLImageElement;
  let width: number;
  let height: number;
  if (bitmap) {
    source = bitmap;
    width = bitmap.width;
    height = bitmap.height;
  } else {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Couldn't read image ${file.name}.`));
        el.src = url;
      });
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process that image in this browser.");
  ctx.fillStyle = "#ffffff"; // JPEG has no transparency — flatten onto white.
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (source instanceof ImageBitmap) source.close();

  const toDataUrl = (quality: number) =>
    new Promise<string | null>((resolve) =>
      canvas.toBlob(
        (b) => {
          if (!b) return resolve(null);
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(b);
        },
        "image/jpeg",
        quality,
      ),
    );

  let best: string | null = null;
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    const dataUrl = await toDataUrl(quality);
    if (!dataUrl) continue;
    best = dataUrl;
    if (dataUrl.length <= 380_000) break;
  }
  if (!best) throw new Error(`Couldn't process image ${file.name}.`);
  return best;
}
