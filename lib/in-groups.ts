/** A list cut into groups of at most `size`, in order. */
export function groupsOf<T>(list: readonly T[], size: number): T[][] {
  const step = Math.max(1, Math.floor(size));
  const out: T[][] = [];
  for (let start = 0; start < list.length; start += step) out.push(list.slice(start, start + step));
  return out;
}

/**
 * Does `work` for every item, at most `limit` at the same time, and gives the results back in the
 * items' order. The first failure stops the rest from starting and is thrown.
 */
export async function eachAtMost<T, R>(list: readonly T[], limit: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(list.length);
  let next = 0;
  let failed = false;
  async function worker() {
    while (!failed && next < list.length) {
      const index = next++;
      try {
        out[index] = await work(list[index], index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  const workers = Math.max(1, Math.min(Math.floor(limit), list.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return out;
}
