/**
 * Demo mode (DEMO_MODE=1, set by `npm run demo`): whoever opens the app comes in as the demo's
 * owner, with no link, to look around a sample place. Changes are saved like anywhere else, so
 * it is meant for your own computer (or a copy you reset), not for an open public site.
 *
 * The public demo (DEMO_MODE=1 and DEMO_PUBLIC=1, the live demo online) is open to anyone, so it
 * works differently:
 * - A visitor chooses who to be at the door (/demo): an admin, family who see everything, or
 *   family who see only the selection. Each is a member of the demo (DEMO_ROLES).
 * - Nothing can be uploaded: no photos, videos, recordings or chats (lib/demo-guard.ts), so
 *   nobody can put their own files on the demo's storage.
 * - The AI gives prepared answers (lib/ai/demo.ts): no provider, no cost.
 * - Every hour the place goes back to its first state (lib/demo-reset.ts), so a visitor's
 *   changes last an hour at most.
 */
export const DEMO_MEMBER_ID = "demoowner001";

export function isDemo(env: Record<string, string | undefined> = process.env): boolean {
  return env.DEMO_MODE === "1";
}

/** The live demo online, open to anyone (see above). */
export function isPublicDemo(env: Record<string, string | undefined> = process.env): boolean {
  return isDemo(env) && env.DEMO_PUBLIC === "1";
}

export type DemoRole = "admin" | "family" | "selection";
export const DEMO_ROLE_ORDER: DemoRole[] = ["admin", "family", "selection"];

/** Who a visitor can be at the door, and the demo member each one is (demo/content.ts). */
export const DEMO_ROLES: Record<DemoRole, string> = {
  admin: DEMO_MEMBER_ID,
  family: "demodaniel01",
  selection: "demomiriam01",
};

/** The demo members behind the door: never blocked, removed or changed in the public demo. */
export function isDoorMember(memberId: string): boolean {
  return Object.values(DEMO_ROLES).includes(memberId);
}

/** The role a member stands for at the door, if any. */
export function roleOf(memberId: string): DemoRole | null {
  return DEMO_ROLE_ORDER.find((role) => DEMO_ROLES[role] === memberId) ?? null;
}

/** How long the public demo keeps a visitor's changes before it goes back to its first state. */
export const DEMO_RESET_MS = 60 * 60 * 1000;
