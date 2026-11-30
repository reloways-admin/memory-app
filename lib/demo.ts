/**
 * Demo mode (DEMO_MODE=1, set by `npm run demo`): whoever opens the app comes in as the demo's
 * owner, with no link, to look around a sample place. Changes are saved like anywhere else, so
 * it is meant for your own computer (or a copy you reset), not for an open public site.
 */
export const DEMO_MEMBER_ID = "demoowner001";

export function isDemo(env: Record<string, string | undefined> = process.env): boolean {
  return env.DEMO_MODE === "1";
}
