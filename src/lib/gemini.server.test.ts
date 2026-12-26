import { afterEach, describe, expect, it, vi } from "vitest";
import { geminiPieces, parseGeminiKeys, toGeminiContents } from "./gemini.server";
import { formatMessageWithAttachments } from "./attachments";
import type { ChatMessage } from "./chat-request";

const MESSAGES: ChatMessage[] = [
  { role: "system", content: "You are Destro AI" },
  { role: "user", content: "hi" },
  { role: "assistant", content: "hello" },
  { role: "user", content: "again" },
];

function sseResponse(payloads: string[]): Response {
  const body = payloads.map((p) => `data: ${p}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function part(text: string): string {
  return JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });
}

async function collect(gen: AsyncGenerator<string>): Promise<string[]> {
  const out: string[] = [];
  for await (const piece of gen) out.push(piece);
  return out;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseGeminiKeys", () => {
  it("reads comma-separated, numbered, and legacy keys in order without duplicates", () => {
    const keys = parseGeminiKeys({
      GEMINI_API_KEY: " a , b,,a ",
      GEMINI_API_KEY_2: "c",
      VITE_GEMINI_KEY_1: "d",
      VITE_GEMINI_KEY: "e",
    });
    expect(keys).toEqual(["a", "b", "e", "d", "c"]);
  });

  it("returns an empty list when nothing is configured", () => {
    expect(parseGeminiKeys({})).toEqual([]);
  });
});

describe("toGeminiContents", () => {
  it("splits embedded images into inlineData parts", () => {
    const content = formatMessageWithAttachments("Describe this", [
      {
        name: "cat.png",
        content: "",
        imageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      },
    ]);
    const { contents } = toGeminiContents([
      { role: "system", content: "sys" },
      { role: "user", content },
    ]);
    expect(contents).toHaveLength(1);
    const parts = contents[0]!.parts;
    expect(parts[0]).toEqual({ text: "Describe this" });
    expect(parts[1]).toEqual({
      inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" },
    });
  });
});

describe("geminiPieces", () => {
  it("yields text from SSE data lines and maps system/assistant roles for Gemini", async () => {
    const fetchMock = vi.fn(async () => sseResponse([part("Hel"), part("lo"), part("!")]));
    vi.stubGlobal("fetch", fetchMock);

    const pieces = await collect(geminiPieces(["key-1"], MESSAGES, new AbortController().signal));

    expect(pieces).toEqual(["Hel", "lo", "!"]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(":streamGenerateContent?alt=sse&key=key-1");
    const sent = JSON.parse(init.body as string) as {
      systemInstruction?: { parts: { text: string }[] };
      contents: { role: string; parts: { text: string }[] }[];
    };
    expect(sent.systemInstruction?.parts[0]?.text).toBe("You are Destro AI");
    expect(sent.contents.map((c) => c.role)).toEqual(["user", "model", "user"]);
  });

  it("falls through to the next key when the first one fails before yielding", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("bad key", { status: 400 }))
      .mockResolvedValueOnce(sseResponse([part("second key works")]));
    vi.stubGlobal("fetch", fetchMock);

    const pieces = await collect(
      geminiPieces(["bad", "good"], MESSAGES, new AbortController().signal),
    );

    expect(pieces).toEqual(["second key works"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls through to the next candidate model when the tier model 404s", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("retired model", { status: 404 }))
      .mockResolvedValueOnce(sseResponse([part("fallback model works")]));
    vi.stubGlobal("fetch", fetchMock);

    const pieces = await collect(
      geminiPieces(["only-key"], MESSAGES, new AbortController().signal, "fast"),
    );

    expect(pieces).toEqual(["fallback model works"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [firstUrl] = fetchMock.mock.calls[0] as unknown as [string];
    const [secondUrl] = fetchMock.mock.calls[1] as unknown as [string];
    expect(firstUrl).toContain("gemini-3.1-flash-lite");
    expect(secondUrl).toContain("gemini-3.5-flash-lite");
  });

  it("throws when every key fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 403 })),
    );

    await expect(
      collect(geminiPieces(["k1", "k2"], MESSAGES, new AbortController().signal)),
    ).rejects.toThrow(/403/);
  });
});
