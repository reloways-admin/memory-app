/**
 * The photo shown for a member next to what they wrote: one they chose here (stored with the
 * other photos, shown only to signed-in members), else the one Google gave at sign-in, else none
 * (components/Avatar.tsx then shows the first letter of the name).
 */
export function faceUrl(member: { photo: string | null; picture: string | null }): string | null {
  if (member.photo) return `/media/${member.photo}`;
  return member.picture;
}
