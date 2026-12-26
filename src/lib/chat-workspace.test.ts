import { describe, expect, it } from "vitest";
import { checklistItems, emptyWorkspace, firstCodeBlock, parseWorkspace, responseSources, workspaceKey } from "./chat-workspace";

describe("chat workspace", () => {
  it("restores valid data and ignores malformed storage", () => {
    expect(parseWorkspace("{")).toEqual(emptyWorkspace());
    expect(parseWorkspace(JSON.stringify({ canvas: "hello", tasks: [null, { id: "1", title: "Read", done: false, due: "" }] })).tasks).toHaveLength(1);
    expect(parseWorkspace('{"canvas":"hello"}').canvas).toBe("hello");
    expect(workspaceKey("u", "c")).not.toBe(workspaceKey("v", "c"));
  });
  it("extracts unique checklist items and links", () => {
    expect(checklistItems("- [ ] Read\n- [x] Write\n- [ ] Read\nordinary text")).toEqual(["Read", "Write"]);
    expect(responseSources("[A](https://example.com) [B](https://example.com/) [bad](ftp://example.com)")).toEqual([{ title: "A", url: "https://example.com/" }]);
  });
  it("extracts the first code block for the canvas", () => {
    const fence = String.fromCharCode(96).repeat(3);
    expect(firstCodeBlock(fence + "html\n<h1>Hi</h1>\n" + fence)).toBe("<h1>Hi</h1>");
    expect(firstCodeBlock("plain text")).toBeUndefined();
  });
});
