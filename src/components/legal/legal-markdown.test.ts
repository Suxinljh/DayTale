import { describe, expect, it } from "vitest";

import { parseLegalMarkdown, splitLegalDocument } from "./legal-document";

import privacySource from "../../../docs/legal/隐私政策.md?raw";
import termsSource from "../../../docs/legal/用户协议.md?raw";

/** The body only: the page lays out the title and version block itself. */
function body(source: string) {
  return parseLegalMarkdown(splitLegalDocument(source).body);
}

describe("parseLegalMarkdown", () => {
  it("keeps every section of the user agreement", () => {
    const blocks = body(termsSource);
    const headings = blocks.filter((block) => block.kind === "heading");

    expect(headings).toHaveLength(13);
    expect(headings[0]).toMatchObject({ text: "一、协议的接受与适用" });
    expect(headings.at(-1)).toMatchObject({ text: "十三、其他" });
  });

  it("turns the prohibited conduct into a real list", () => {
    const lists = body(termsSource).filter((block) => block.kind === "list");

    expect(lists.length).toBeGreaterThanOrEqual(2);
    expect(lists.every((list) => list.kind === "list" && list.ordered)).toBe(true);
    expect(lists[0]?.kind === "list" && lists[0].items.length).toBe(4);
  });

  it("reads both tables in the privacy policy", () => {
    const tables = body(privacySource).filter((block) => block.kind === "table");

    expect(tables).toHaveLength(2);
    const [collected, retention] = tables;
    expect(collected?.kind === "table" && collected.head).toEqual([
      "类别",
      "具体内容",
      "用途",
      "是否必需",
    ]);
    expect(collected?.kind === "table" && collected.rows.length).toBeGreaterThanOrEqual(
      7,
    );
    expect(retention?.kind === "table" && retention.head).toEqual(["数据", "保留期限"]);
  });

  it("does not leave a table row behind as a paragraph", () => {
    const paragraphs = body(privacySource).filter((block) => block.kind === "paragraph");

    expect(paragraphs.every((block) => block.kind === "paragraph")).toBe(true);
    expect(
      paragraphs.filter(
        (block) => block.kind === "paragraph" && block.text.startsWith("|"),
      ),
    ).toHaveLength(0);
  });

  it("leaves no placeholder for the entity that signs the documents", () => {
    expect(termsSource).toContain("DayTale团队");
    expect(privacySource).toContain("DayTale团队");
    expect(termsSource).not.toContain("＿＿＿");
    expect(privacySource).not.toContain("＿＿＿");
  });
});
