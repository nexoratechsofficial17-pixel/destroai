import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import {
  classifyDocument,
  extractDocumentText,
  pptxSlideText,
  decodeXmlEntities,
} from "./file-intelligence";
import {
  extractEmbeddedImages,
  formatMessageWithAttachments,
  parseMessageAttachments,
  stripImageData,
  textLengthExcludingImages,
} from "./attachments";

describe("classifyDocument", () => {
  it("classifies documents and images", () => {
    expect(classifyDocument({ name: "a.pdf", type: "application/pdf" })).toBe("pdf");
    expect(classifyDocument({ name: "a.docx", type: "" })).toBe("docx");
    expect(classifyDocument({ name: "a.pptx", type: "" })).toBe("pptx");
    expect(classifyDocument({ name: "a.xlsx", type: "" })).toBe("xlsx");
    expect(classifyDocument({ name: "a.png", type: "image/png" })).toBe("image");
    expect(classifyDocument({ name: "a.txt", type: "text/plain" })).toBe("text");
    expect(classifyDocument({ name: "notes.md", type: "" })).toBe("text");
  });

  it("rejects unsupported image types", () => {
    expect(classifyDocument({ name: "a.bmp", type: "image/bmp" })).toBeNull();
  });
});

describe("pptxSlideText", () => {
  it("extracts paragraph text with entity decoding", () => {
    const xml = `<p:sld><p:spTree>
      <p:sp><p:txBody><a:p><a:r><a:t>Revenue &amp; growth</a:t></a:r></a:p>
      <a:p><a:r><a:t>Up 12% &#8212; Q3</a:t></a:r></a:p></p:txBody></p:sp>
    </p:spTree></p:sld>`;
    expect(pptxSlideText(xml)).toBe("Revenue & growth\nUp 12% — Q3");
  });

  it("falls back to raw runs when there are no paragraphs", () => {
    expect(pptxSlideText("<a:t>Alpha</a:t> <a:t>Beta</a:t>")).toBe("Alpha Beta");
  });

  it("decodes xml entities", () => {
    expect(decodeXmlEntities("&lt;x&gt; &quot;q&quot; &#65;")).toBe('<x> "q" A');
  });
});

describe("extractDocumentText (generated fixtures)", () => {
  it("extracts PPTX slide text with [Slide N] markers", async () => {
    const zip = new JSZip();
    zip.file(
      "ppt/slides/slide1.xml",
      `<p:sld><p:spTree><p:txBody><a:p><a:r><a:t>First slide</a:t></a:r></a:p></p:txBody></p:spTree></p:sld>`,
    );
    zip.file(
      "ppt/slides/slide2.xml",
      `<p:sld><p:spTree><p:txBody><a:p><a:r><a:t>Second slide</a:t></a:r></a:p></p:txBody></p:spTree></p:sld>`,
    );
    const buf = await zip.generateAsync({ type: "arraybuffer" });
    const file = new File([buf], "deck.pptx", {
      type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    });
    const { kind, text } = await extractDocumentText(file);
    expect(kind).toBe("pptx");
    expect(text).toContain("[Slide 1]\nFirst slide");
    expect(text).toContain("[Slide 2]\nSecond slide");
  });

  it("extracts XLSX sheets as CSV text with sheet names", async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["Name", "Score"],
      ["Ada", 9],
      ["Bo", 7],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Grades");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const file = new File([buf], "grades.xlsx");
    const { kind, text } = await extractDocumentText(file);
    expect(kind).toBe("xlsx");
    expect(text).toContain("[Sheet: Grades]");
    expect(text).toContain("Name,Score");
    expect(text).toContain("Ada,9");
  });

  it("extracts DOCX body text", async () => {
    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    );
    zip.file(
      "_rels/.rels",
      `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    );
    zip.file(
      "word/document.xml",
      `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello from docx</w:t></w:r></w:p></w:body></w:document>`,
    );
    const buf = await zip.generateAsync({ type: "arraybuffer" });
    const file = new File([buf], "doc.docx");
    const { kind, text } = await extractDocumentText(file);
    expect(kind).toBe("docx");
    expect(text).toContain("Hello from docx");
  });

  it("reads plain text files", async () => {
    const file = new File(["plain text content"], "a.txt", { type: "text/plain" });
    const { kind, text } = await extractDocumentText(file);
    expect(kind).toBe("text");
    expect(text).toBe("plain text content");
  });
});

describe("image attachment blocks", () => {
  const dataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEB";

  it("round-trips format → extract → strip", () => {
    const built = formatMessageWithAttachments("What is in this picture?", [
      { name: "photo.jpg", content: "", imageDataUrl: dataUrl },
    ]);
    const images = extractEmbeddedImages(built);
    expect(images).toHaveLength(1);
    expect(images[0]!.name).toBe("photo.jpg");
    expect(images[0]!.mime).toBe("image/jpeg");
    expect(images[0]!.data).toBe("/9j/4AAQSkZJRgABAQEB");

    const stripped = stripImageData(built);
    expect(stripped).toContain("[Attached image: photo.jpg]");
    expect(stripped).not.toContain("base64");
    expect(textLengthExcludingImages(built)).toBeLessThan(120);
  });

  it("parseMessageAttachments surfaces image chips", () => {
    const built = formatMessageWithAttachments("look", [
      { name: "photo.jpg", content: "", imageDataUrl: dataUrl },
      { name: "notes.txt", content: "hello" },
    ]);
    const parsed = parseMessageAttachments(built);
    expect(parsed.text).toBe("look");
    expect(parsed.attachments.map((a) => a.name)).toEqual(["photo.jpg", "notes.txt"]);
    expect(parsed.attachments[1]!.content).toBe("hello");
  });
});
