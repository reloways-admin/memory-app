/**
 * Whether a waiting photo goes in (true), is left out (false), or isn't decided yet (null).
 * Only a decided "out" can be deleted with the photos left out, so a photo is never deleted unseen:
 * - set aside: kept here for later, in or out only by the person's own ✓ / ✗;
 * - the person's own ✓ / ✗ next;
 * - not looked at by the AI yet (with the AI on): not decided;
 * - one the AI says the family may want to see first: not decided, the person decides;
 * - else as the AI left it: marked photos (screenshots, documents) and near-copies out, the rest in.
 */
export function decide(
  item: { flag: string | null; care: string | null; held: boolean; checked: boolean; group: string | null; best: boolean },
  own: boolean | null | undefined,
  aiOn: boolean,
): boolean | null {
  if (item.held) return own ?? null;
  if (own === true || own === false) return own;
  if (aiOn && !item.checked) return null;
  if (item.care) return null;
  return !item.flag && !(item.group && !item.best);
}
