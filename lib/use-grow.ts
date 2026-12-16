"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

/**
 * A writing box as tall as the words in it: it grows while writing or pasting and shrinks back, so a
 * long letter is read in the page, not in a small box of its own. Its rows are the least it shows.
 * The page stays where it is while the box is measured.
 */
export function useGrow(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = useCallback(() => {
    const box = ref.current;
    if (!box) return;
    const y = window.scrollY;
    box.style.height = "auto";
    const edges = box.offsetHeight - box.clientHeight;
    box.style.height = `${box.scrollHeight + edges}px`;
    if (window.scrollY !== y) window.scrollTo({ top: y });
  }, []);
  useLayoutEffect(fit, [value, fit]);
  useEffect(() => {
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [fit]);
  return ref;
}
