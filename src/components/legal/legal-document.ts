/**
 * The tiniest Markdown renderer the legal pages need.
 *
 * The two documents are bundled straight from `docs/legal/*.md` so the page and
 * the file can never say different things. A full parser would pull in a
 * dependency for a fixed, hand-written subset: headings, paragraphs, ordered
 * and unordered lists, pipe tables, rules and bold. Anything outside that
 * subset renders as its own text rather than silently disappearing.
 */

export type LegalBlock =
  | { kind: "heading"; level: 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "rule" };

const TABLE_SEPARATOR = /^\|[\s:|-]+\|$/;
/** `---`, `***` and `___` are the same rule; formatters pick different ones. */
const RULE = /^([-*_])\1{2,}$/;

/**
 * Splits the title block from the body. Anchor on the first section heading
 * instead of the rule that follows the metadata: the documents are formatted by
 * an editor, and the rule's spelling (`---` / `***`) is not something the page
 * should depend on.
 */
export function splitLegalDocument(source: string): { meta: string[]; body: string } {
  const lines = source.split("\n");
  const meta: string[] = [];
  let index = 0;

  for (; index < lines.length; index += 1) {
    const line = (lines[index] ?? "").trim();
    if (line.startsWith("## ")) break;
    if (!line || line.startsWith("# ") || RULE.test(line)) continue;
    meta.push(line);
  }

  return { meta, body: lines.slice(index).join("\n") };
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

export function parseLegalMarkdown(source: string): LegalBlock[] {
  const lines = source.split("\n");
  const blocks: LegalBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = (lines[index] ?? "").trim();

    if (!line) {
      index += 1;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ kind: "rule" });
      index += 1;
      continue;
    }

    if (line.startsWith("### ")) {
      blocks.push({ kind: "heading", level: 3, text: line.slice(4) });
      index += 1;
      continue;
    }

    if (line.startsWith("## ")) {
      blocks.push({ kind: "heading", level: 2, text: line.slice(3) });
      index += 1;
      continue;
    }

    if (line.startsWith("|")) {
      const rows: string[] = [];
      while (index < lines.length && (lines[index] ?? "").trim().startsWith("|")) {
        rows.push((lines[index] ?? "").trim());
        index += 1;
      }
      const [head, ...body] = rows.filter((row) => !TABLE_SEPARATOR.test(row));
      if (head) {
        blocks.push({ kind: "table", head: cells(head), rows: body.map(cells) });
      }
      continue;
    }

    const ordered = /^\d+\.\s/.test(line);
    if (ordered || line.startsWith("- ")) {
      const items: string[] = [];
      const pattern = ordered ? /^\d+\.\s+/ : /^-\s+/;
      while (index < lines.length) {
        const next = (lines[index] ?? "").trim();
        if (!next) {
          // Editors write "loose" lists with a blank line between items; keep
          // reading while the next non-blank line is still an item.
          let lookahead = index + 1;
          while (lookahead < lines.length && !(lines[lookahead] ?? "").trim()) {
            lookahead += 1;
          }
          if (lookahead < lines.length && pattern.test((lines[lookahead] ?? "").trim())) {
            index = lookahead;
            continue;
          }
          break;
        }
        if (!pattern.test(next)) break;
        items.push(next.replace(pattern, ""));
        index += 1;
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }

    // One source line is one paragraph: the documents are written that way, and
    // joining lines would run the metadata block together.
    blocks.push({ kind: "paragraph", text: line });
    index += 1;
  }

  return blocks;
}
