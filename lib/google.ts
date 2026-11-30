import "server-only";
import { Google } from "arctic";
import { headers } from "next/headers";

/**
 * Sign-in with Google is offered when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set. Google
 * only proves the email address; the address must belong to a member (or the person asks to
 * come in). The return address is APP_URL + /auth/google/callback, which must be registered
 * in the Google Cloud console.
 */
export function googleEnabled(): boolean {
  return !!googleId() && !!googleSecret();
}

// Google's IDs and secrets never contain spaces or line breaks; a value pasted from a wrapped
// window often does, and Google then answers "invalid_client". So they are taken without them.
const compact = (value: string | undefined) => (value ?? "").replace(/\s+/g, "");
const googleId = () => compact(process.env.GOOGLE_CLIENT_ID);
const googleSecret = () => compact(process.env.GOOGLE_CLIENT_SECRET);

/** The app's own address: APP_URL, else the address this request came to. */
export async function appUrl(): Promise<string> {
  const fixed = process.env.APP_URL?.trim();
  if (fixed) return fixed.replace(/\/$/, "");
  const all = await headers();
  const host = all.get("x-forwarded-host") ?? all.get("host") ?? "127.0.0.1:3031";
  const proto = all.get("x-forwarded-proto") ?? (host.startsWith("127.0.0.1") || host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function googleClient(): Promise<Google> {
  return new Google(googleId(), googleSecret(), `${await appUrl()}/auth/google/callback`);
}

export const GOOGLE_STATE = "memory_google_state";
export const GOOGLE_VERIFIER = "memory_google_verifier";
/** What the trip to Google is for: "invite:<token>" (an invitation) or "link" (My settings). */
export const GOOGLE_INTENT = "memory_google_intent";

/** An invitation token as it appears in a link (checked before it goes into a cookie). */
export function isInviteToken(value: string | null | undefined): value is string {
  return !!value && /^[A-Za-z0-9_-]{20,100}$/.test(value);
}
