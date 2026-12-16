import type { ClipboardEvent } from "react";

/**
 * Words pasted from a written document (Google Docs, Word, a web page). The plain text the browser
 * pastes keeps only one line break between paragraphs, so a letter's paragraphs ran into each other
 * once saved (the site shows paragraphs by an empty line between them, .words: pre-line). Read from
 * the copy's HTML instead, each paragraph stays a paragraph with an empty line after it; a line
 * broken inside a paragraph (Shift+Enter) stays one line break; list items stay one under the other
 * with their bullet or number. A copy with no paragraphs in it (a chat, a notes app, a few words)
 * is left to the browser.
 */

/** The little of a DOM node this needs, so it can be read without a browser too. */
export type PastedNode = {
  nodeType: number;
  nodeName: string;
  nodeValue: string | null;
  childNodes: ArrayLike<PastedNode>;
};

const PARAGRAPHS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "LI"]);
const BLOCKS = new Set([
  ...PARAGRAPHS,
  "DIV", "BLOCKQUOTE", "PRE", "UL", "OL", "TABLE", "TR", "TD", "TH", "SECTION", "ARTICLE",
  "HEADER", "FOOTER", "DT", "DD", "FIGCAPTION", "HR",
]);
const SKIP = new Set(["HEAD", "STYLE", "SCRIPT", "TITLE", "META", "TEMPLATE", "NOSCRIPT"]);

type Part = { text: string; list: number | null };

/** The paragraphs in a pasted copy, or null when it has none (then the browser's own paste is right). */
export function pastedParagraphs(root: PastedNode): string[] | null {
  const parts: Part[] = [];
  const lists: { ordered: boolean; count: number }[] = [];
  let line = "";
  let mark = "";
  let found = false;
  let lastList = 0;
  let list = 0;
  const flush = () => {
    const text = line
      .split("\n")
      .map((one) => one.replace(/[ \t]+/g, " ").trim())
      .join("\n")
      .replace(/^\n+|\n+$/g, "");
    line = "";
    if (!text) return;
    parts.push({ text: mark + text, list: mark ? list : null });
    mark = "";
  };
  const walk = (node: PastedNode) => {
    if (node.nodeType === 3) {
      line += (node.nodeValue ?? "").replace(/[\r\n\t ]+/g, " ").replace(/ /g, " ");
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return;
    const name = node.nodeName.toUpperCase();
    if (SKIP.has(name)) return;
    if (name === "BR") {
      line += "\n";
      return;
    }
    const block = BLOCKS.has(name);
    if (PARAGRAPHS.has(name)) found = true;
    if (block) flush();
    if (name === "UL" || name === "OL") {
      // A list inside a list belongs to it; a list of its own starts a new block.
      if (!lists.length) list = ++lastList;
      lists.push({ ordered: name === "OL", count: 0 });
    }
    if (name === "LI") {
      const inside = lists[lists.length - 1];
      if (inside) inside.count += 1;
      mark = inside?.ordered ? `${inside.count}. ` : "• ";
    }
    for (const child of Array.from(node.childNodes)) walk(child);
    if (block) flush();
    if (name === "UL" || name === "OL") lists.pop();
    if (name === "LI") mark = "";
  };
  walk(root);
  flush();
  if (!found || !parts.length) return null;
  // Items of one list stay together, one under the other; everything else is a paragraph of its own.
  const joined: string[] = [];
  parts.forEach((part, index) => {
    const before = parts[index - 1];
    if (part.list !== null && before?.list === part.list) joined[joined.length - 1] += `\n${part.text}`;
    else joined.push(part.text);
  });
  return joined;
}

/** The words to paste, paragraphs apart; null when the browser's own paste is the same. */
export function pastedText(html: string | null | undefined): string | null {
  if (!html || typeof DOMParser === "undefined") return null;
  const paragraphs = pastedParagraphs(new DOMParser().parseFromString(html, "text/html").body);
  return paragraphs && paragraphs.length > 1 ? paragraphs.join("\n\n") : null;
}

/** On a writing box: a copy from a document comes in with its paragraphs, and undo still works. */
export function pasteParagraphs(event: ClipboardEvent<HTMLTextAreaElement>) {
  const text = pastedText(event.clipboardData?.getData("text/html"));
  if (text === null) return;
  event.preventDefault();
  const box = event.currentTarget;
  if (document.execCommand?.("insertText", false, text)) return;
  box.setRangeText(text, box.selectionStart, box.selectionEnd, "end");
  box.dispatchEvent(new Event("input", { bubbles: true }));
}
