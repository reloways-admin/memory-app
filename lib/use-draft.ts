"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Words being written that aren't saved yet (a new story, a change to a memory, a comment, a note on
 * the wall) are kept on this device as they are typed, so a reload or a closed tab doesn't lose
 * them; saving clears them. Nothing leaves the device until the person saves. The page first shows
 * the starting words (as the server rendered it) and then the kept ones, so nothing flickers wrongly.
 */
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(`draft:${key}`);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(`draft:${key}`);
    else window.localStorage.setItem(`draft:${key}`, value);
  } catch {
    // Storage full or off: the words still work, only without the safety copy.
  }
  for (const listener of listeners) listener();
}

/** [the words, change them, forget the kept copy (after saving)]. */
export function useDraft(key: string, initial: string): [string, (value: string) => void, () => void] {
  const kept = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const set = useCallback((value: string) => write(key, value === initial ? null : value), [key, initial]);
  const clear = useCallback(() => write(key, null), [key]);
  return [kept ?? initial, set, clear];
}

function subscribeOthers(listener: () => void) {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

/**
 * A larger piece of work kept the same way (a slideshow being made), as text: [the kept copy, keep
 * a new one (null: forget it)]. The page holds the work itself and only starts from the kept copy,
 * so a full or closed storage loses just the safety copy, and keeping it does not draw the page again.
 */
export function useKept(key: string): [string | null, (value: string | null) => void] {
  const kept = useSyncExternalStore(
    subscribeOthers,
    () => read(key),
    () => null,
  );
  const keep = useCallback((value: string | null) => write(key, value), [key]);
  return [kept, keep];
}
