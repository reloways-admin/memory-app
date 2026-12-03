"use client";

import { Children, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A long list shown in steps: the first `step` items, then the next ones each time its end comes near the
 * screen (two screens ahead). Each step is a block of its own (`blockClass`, e.g. "masonry"), so the
 * columns already on screen don't move when more come below. For a server page's list (app/mine): the
 * page draws every item, only the first ones become part of the page at once.
 */
export function More({
  children,
  step = 40,
  className,
  blockClass,
  as: Block = "div",
}: {
  children: ReactNode;
  step?: number;
  className?: string;
  blockClass?: string;
  as?: "div" | "ul";
}) {
  const all = Children.toArray(children);
  const [count, setCount] = useState(step);
  const end = useRef<HTMLDivElement>(null);
  const more = count < all.length;
  useEffect(() => {
    const el = end.current;
    if (!more || !el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setCount((n) => n + step);
    }, { rootMargin: "200% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, count, step]);
  const blocks: ReactNode[] = [];
  for (let start = 0; start < Math.min(count, all.length); start += step) {
    blocks.push(
      <Block key={start} className={blockClass}>
        {all.slice(start, start + step)}
      </Block>,
    );
  }
  return (
    <div className={className}>
      {blocks}
      {more && <div ref={end} aria-hidden="true" className="h-px" />}
    </div>
  );
}
