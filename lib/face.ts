/**
 * The photo shown for a member next to what they wrote: one they chose here (stored with the
 * other photos, shown only to signed-in members), else the one Google gave at sign-in, else the
 * close-up of their own card on the People page, cut around their face in the photos
 * (`portrait`, lib/portrait.ts), else none (components/Avatar.tsx then shows the first letter).
 */
export function faceUrl(member: { photo: string | null; picture: string | null; portrait?: string | null }): string | null {
  if (member.photo) return `/media/${member.photo}`;
  return member.picture ?? (member.portrait ? `/media/${member.portrait}` : null);
}

