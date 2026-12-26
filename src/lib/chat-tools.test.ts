import { describe, expect, it } from "vitest";
import { parseChatRequestBody } from "./chat-request";

describe("chat tool modes", () => {
  const base = { conversationId: "test", mode: "send", model: "balanced" };
  it("passes supported modes to the chat route", () => {
    expect(parseChatRequestBody(JSON.stringify({ ...base, toolMode: "web" }))?.toolMode).toBe("web");
    expect(parseChatRequestBody(JSON.stringify({ ...base, toolMode: "school" }))?.toolMode).toBe("school");
  });
  it("ignores unknown modes for older clients", () => {
    expect(parseChatRequestBody(JSON.stringify({ ...base, toolMode: "unknown" }))?.toolMode).toBeUndefined();
  });
});
