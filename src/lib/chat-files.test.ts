import { describe, expect, it } from "vitest";
import {
  CHAT_FILE_TYPES,
  MAX_CHAT_ATTACHMENTS,
  MAX_CHAT_FILE_BYTES,
  MAX_CHAT_TOTAL_BYTES,
  hasExpectedFileSignature,
  isChatAttachmentRef,
  validateChatFiles,
} from "./chat-files";

describe("chat attachment rules", () => {
  it("accepts up to three supported files within the 12 MB combined limit", () => {
    expect(MAX_CHAT_ATTACHMENTS).toBe(3);
    expect(MAX_CHAT_TOTAL_BYTES).toBe(12 * 1024 * 1024);
    expect(
      validateChatFiles([
        { name: "a.pdf", type: "application/pdf", size: 4 * 1024 * 1024 },
        { name: "b.png", type: "image/png", size: 4 * 1024 * 1024 },
        { name: "c.jpg", type: "image/jpeg", size: 4 * 1024 * 1024 },
      ]),
    ).toBeNull();
  });

  it("rejects files larger than 8 MB and unsupported formats", () => {
    expect(MAX_CHAT_FILE_BYTES).toBe(8 * 1024 * 1024);
    expect(
      validateChatFiles([
        { name: "large.pdf", type: "application/pdf", size: MAX_CHAT_FILE_BYTES + 1 },
      ]),
    ).toContain("8 MB");
    expect(validateChatFiles([{ name: "script.js", type: "text/javascript", size: 5 }])).toContain(
      "PDF",
    );
  });

  it("accepts an attachment reference only inside the signed-in user's folder", () => {
    const userId = "65c1db47-c457-4bdb-9154-8a2e3d31a90f";
    const ref = {
      path: `${userId}/c6bb59a8-5de0-4469-ae83-8468310f9557-report.pdf`,
      name: "report.pdf",
      type: "application/pdf",
      size: 100,
    };
    expect(isChatAttachmentRef(ref, userId)).toBe(true);
    expect(isChatAttachmentRef({ ...ref, path: `another-user/${ref.path}` }, userId)).toBe(false);
  });

  it("checks PDF and image file signatures before sending bytes to a model", () => {
    expect(hasExpectedFileSignature("application/pdf", new TextEncoder().encode("%PDF-1.7"))).toBe(
      true,
    );
    expect(
      hasExpectedFileSignature("image/png", Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])),
    ).toBe(true);
    expect(hasExpectedFileSignature("image/jpeg", Uint8Array.from([255, 216, 255, 0]))).toBe(true);
    expect(hasExpectedFileSignature("image/webp", new TextEncoder().encode("RIFF0000WEBP"))).toBe(
      true,
    );
    expect(hasExpectedFileSignature("application/pdf", new TextEncoder().encode("not a pdf"))).toBe(
      false,
    );
    expect(Object.keys(CHAT_FILE_TYPES)).toEqual([
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
  });
});
