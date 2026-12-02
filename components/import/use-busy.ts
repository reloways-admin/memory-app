"use client";

import { useCallback, useState } from "react";

/**
 * Which items of a "To review" list are being saved: only their own buttons wait, and the rest of
 * the list stays usable (one shared wait kept every button grey while the long page reloaded).
 */
export function useBusy() {
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const run = useCallback((ids: string[], work: () => Promise<void>) => {
    setBusy((now) => new Set([...now, ...ids]));
    void work().finally(() => setBusy((now) => new Set([...now].filter((id) => !ids.includes(id)))));
  }, []);
  return { busy, run };
}
