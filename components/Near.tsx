"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Whether the browser keeps the screen still by itself when something above it grows (Chrome, Firefox; not Safari). */
const keepsPlace = () => typeof CSS !== "undefined" && CSS.supports("overflow-anchor", "auto");

/**
 * A long list drawn in groups as they come near the screen (two screens ahead). Until then each item
 * stands as an empty space of about its size (`ghost`), so the page keeps its length and a list of
 * thousands opens and scrolls like a short one. A group once drawn stays drawn. The groups add no box
 * (display: contents): the items stay the grid's or the list's own children, so space between them
 * comes from the parent's `gap`, not from `space-y` or `divide-y`.
 */
export function Near<T>({
  items,
  keyOf,
  render,
  ghost,
  size = 10,
  first = 0,
}: {
  items: T[];
  keyOf: (item: T) => string;
  render: (item: T) => ReactNode;
  ghost: (item: T) => ReactNode;
  /** How many items are drawn together. */
  size?: number;
  /** How many from the start are drawn at once, on the server too. */
  first?: number;
}) {
  const parts: number[] = [];
  for (let start = 0; start < items.length; start += size) parts.push(start);
  // Keyed by position: when an item leaves the list, the groups already drawn stay drawn.
  return parts.map((start) => (
    <Part key={start} items={items.slice(start, start + size)} atOnce={start < first} keyOf={keyOf} render={render} ghost={ghost} />
  ));
}

function Part<T>({ items, atOnce, keyOf, render, ghost }: { items: T[]; atOnce: boolean; keyOf: (item: T) => string; render: (item: T) => ReactNode; ghost: (item: T) => ReactNode }) {
  const [seen, setSeen] = useState(false);
  const shown = seen || atOnce;
  const ref = useRef<HTMLDivElement>(null);
  // Its height while still empty, when it is drawn above the screen (to keep the screen still).
  const was = useRef<number | null>(null);
  const extent = () => {
    const first = ref.current?.firstElementChild;
    const last = ref.current?.lastElementChild;
    if (!first || !last) return null;
    const top = first.getBoundingClientRect().top;
    return { top, height: last.getBoundingClientRect().bottom - top };
  };
  // Which items the group holds now: when one before it is approved or left out, every later group
  // shifts by one, and its new rows must be watched too (watching only the first rows left groups
  // further down empty for good after a few choices).
  const holds = items.map(keyOf).join("\n");
  useEffect(() => {
    const cells = ref.current?.children;
    if (shown || !cells?.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        io.disconnect();
        const box = extent();
        was.current = box && box.top < 0 ? box.height : null;
        setSeen(true);
      },
      { rootMargin: "200% 0px" },
    );
    for (const cell of cells) io.observe(cell);
    return () => io.disconnect();
  }, [shown, holds]);
  useLayoutEffect(() => {
    const before = was.current;
    was.current = null;
    if (before === null || !shown || keepsPlace()) return;
    const box = extent();
    if (box && box.height !== before) window.scrollBy(0, box.height - before);
  }, [shown]);
  return (
    <div ref={ref} className="contents">
      {items.map((item) => (
        <Fragment key={keyOf(item)}>{shown ? render(item) : ghost(item)}</Fragment>
      ))}
    </div>
  );
}
