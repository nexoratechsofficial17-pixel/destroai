import { describe, expect, it } from "vitest";
import { parseChatRequestBody } from "./chat-request";

describe("parseChatRequestBody", () => {
  it("accepts a valid send request", () => {
    const body = parseChatRequestBody(
      JSON.stringify({ conversationId: "abc", content: "hi", mode: "send", model: "fast" }),
    );
    expect(body).toEqual({ conversationId: "abc", content: "hi", mode: "send", model: "fast" });
  });

  it("accepts a regenerate request without content", () => {
    const body = parseChatRequestBody(
      JSON.stringify({ conversationId: "abc", mode: "regenerate", model: "deep" }),
    );
    expect(body).toEqual({ conversationId: "abc", mode: "regenerate", model: "deep" });
    expect(body && "content" in body).toBe(false);
  });

  it("rejects malformed JSON and wrong shapes", () => {
    expect(parseChatRequestBody("not json")).toBeNull();
    expect(parseChatRequestBody("null")).toBeNull();
    expect(parseChatRequestBody(JSON.stringify({ mode: "send", model: "fast" }))).toBeNull();
    expect(
      parseChatRequestBody(JSON.stringify({ conversationId: "abc", mode: "send", model: "nope" })),
    ).toBeNull();
    expect(
      parseChatRequestBody(
        JSON.stringify({ conversationId: "abc", mode: "delete", model: "fast" }),
      ),
    ).toBeNull();
  });

  it("drops a non-string content field instead of trusting it", () => {
    const body = parseChatRequestBody(
      JSON.stringify({ conversationId: "abc", content: 42, mode: "send", model: "balanced" }),
    );
    expect(body?.content).toBeUndefined();
  });
});
