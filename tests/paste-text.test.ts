import { describe, expect, it } from "vitest";
import { pastedParagraphs, type PastedNode } from "@/lib/paste-text";

// A tiny stand-in for the DOM a browser builds from a pasted copy.
const el = (name: string, ...children: (PastedNode | string)[]): PastedNode => ({
  nodeType: 1,
  nodeName: name,
  nodeValue: null,
  childNodes: children.map((child) => (typeof child === "string" ? { nodeType: 3, nodeName: "#text", nodeValue: child, childNodes: [] } : child)),
});
const br = () => el("BR");

describe("pasted paragraphs", () => {
  it("keeps each paragraph of a document apart, the way Google Docs copies it", () => {
    const body = el("BODY", el("B", el("P", el("SPAN", "Dear Ruth,")), br(), el("P", el("SPAN", "We walked "), el("SPAN", "for hours.")), el("P", el("SPAN", "Love, Lena"))));
    expect(pastedParagraphs(body)).toEqual(["Dear Ruth,", "We walked for hours.", "Love, Lena"]);
  });

  it("keeps a line broken inside a paragraph as one line break", () => {
    expect(pastedParagraphs(el("BODY", el("P", "first line", br(), "second line"), el("P", "next")))).toEqual(["first line\nsecond line", "next"]);
  });

  it("drops empty paragraphs and the spaces a document's source adds", () => {
    const body = el("BODY", el("P", "\r\n  one\r\n  two  "), el("P", el("O:P", " ")), el("P", "three"));
    expect(pastedParagraphs(body)).toEqual(["one two", "three"]);
  });

  it("keeps list items together, with their bullet or number", () => {
    const body = el("BODY", el("P", "Things we loved:"), el("UL", el("LI", el("P", "the forest")), el("LI", el("P", "the lake"))), el("OL", el("LI", "first"), el("LI", "second")));
    expect(pastedParagraphs(body)).toEqual(["Things we loved:", "• the forest\n• the lake", "1. first\n2. second"]);
  });

  it("keeps a list inside a list with its items", () => {
    const body = el("BODY", el("UL", el("LI", "a", el("UL", el("LI", "a1"))), el("LI", "b")));
    expect(pastedParagraphs(body)).toEqual(["• a\n• a1\n• b"]);
  });

  it("leaves a copy without paragraphs to the browser", () => {
    expect(pastedParagraphs(el("BODY", el("DIV", "a line"), el("DIV", "another")))).toBeNull();
    expect(pastedParagraphs(el("BODY", el("SPAN", "a few words")))).toBeNull();
  });

  it("skips styles and scripts in the copy", () => {
    expect(pastedParagraphs(el("BODY", el("STYLE", "p { margin: 0 }"), el("P", "only this")))).toEqual(["only this"]);
  });
});
