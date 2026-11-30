import { decodeIdToken, OAuth2RequestError } from "arctic";
import { and, eq, isNull } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentMember, memberForInvite, REQUEST_COOKIE, startSession } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { accessRequests, members } from "@/lib/db/schema";
import { GOOGLE_INTENT, GOOGLE_STATE, GOOGLE_VERIFIER, googleClient, googleEnabled } from "@/lib/google";
import { hashToken, newId, newToken } from "@/lib/ids";

/** Google's profile photo address, only when it is on Google's own image servers (https). */
function googlePhoto(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.endsWith(".googleusercontent.com") ? url.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

/**
 * Back from Google. From an invitation, the verified address becomes the invited member's own and
 * this device comes in. From My settings, it becomes the signed-in member's own. Otherwise an
 * address that belongs to a member signs this device in, and any other address becomes a request
 * to come in (with the name Google gives), for an admin to approve.
 */
export async function GET(request: Request) {
  if (!googleEnabled()) redirect("/signin");
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const jar = await cookies();
  const savedState = jar.get(GOOGLE_STATE)?.value;
  const verifier = jar.get(GOOGLE_VERIFIER)?.value;
  const intent = jar.get(GOOGLE_INTENT)?.value ?? null;
  jar.delete(GOOGLE_STATE);
  jar.delete(GOOGLE_VERIFIER);
  jar.delete(GOOGLE_INTENT);
  if (!code || !state || !savedState || !verifier || state !== savedState) {
    // Why, without any value: so a failed sign-in can be told apart in the logs.
    console.error("[google] sign-in stopped:", !code ? `no code (${url.searchParams.get("error") ?? "none"})` : !savedState || !verifier ? "no state cookie" : "state mismatch");
    redirect("/signin?google=failed");
  }

  let email: string | null = null;
  let name: string | null = null;
  let picture: string | null = null;
  try {
    const tokens = await (await googleClient()).validateAuthorizationCode(code, verifier);
    // The token came straight from Google's token endpoint over TLS, so its claims can be read as they are.
    const claims = decodeIdToken(tokens.idToken()) as { email?: string; email_verified?: boolean; name?: string; picture?: string };
    if (claims.email && claims.email_verified) {
      email = claims.email.trim().toLowerCase();
      name = claims.name?.trim().slice(0, 80) || null;
      picture = googlePhoto(claims.picture);
    }
  } catch (error) {
    console.error("[google] code exchange failed:", error instanceof OAuth2RequestError ? error.code : error instanceof Error ? error.name : "unknown");
    redirect("/signin?google=failed");
  }
  if (!email) {
    console.error("[google] sign-in stopped: no verified email");
    redirect("/signin?google=failed");
  }

  const db = await getDb();
  const owner = (await db.select({ id: members.id }).from(members).where(eq(members.email, email)).limit(1))[0];

  // From an invitation: the Google address joins it, unless someone else here already has it.
  if (intent?.startsWith("invite:")) {
    const token = intent.slice("invite:".length);
    const invited = await memberForInvite(db, token);
    if (!invited) redirect(`/join/${encodeURIComponent(token)}?invalid=1`);
    if (owner && owner.id !== invited.id) redirect(`/join/${encodeURIComponent(token)}?google=taken`);
    await db.update(members).set({ email, picture }).where(eq(members.id, invited.id));
    await startSession(db, invited.id, (await headers()).get("user-agent"));
    redirect("/");
  }

  // From My settings: the Google address becomes mine.
  if (intent === "link") {
    const viewer = await currentMember();
    if (!viewer) redirect("/signin");
    if (owner && owner.id !== viewer.id) redirect("/me?google=taken");
    await db.update(members).set({ email, picture }).where(eq(members.id, viewer.id));
    redirect("/me?google=linked");
  }

  const member = (await db.select({ id: members.id }).from(members).where(and(eq(members.email, email), isNull(members.revokedAt))).limit(1))[0];
  if (member) {
    if (picture) await db.update(members).set({ picture }).where(eq(members.id, member.id));
    await startSession(db, member.id, (await headers()).get("user-agent"));
    redirect("/");
  }

  // Not a member yet: one open request per address.
  const open = (
    await db
      .select({ id: accessRequests.id })
      .from(accessRequests)
      .where(and(eq(accessRequests.email, email), eq(accessRequests.status, "pending")))
      .limit(1)
  )[0];
  const token = newToken();
  if (open) {
    await db.update(accessRequests).set({ tokenHash: hashToken(token) }).where(eq(accessRequests.id, open.id));
  } else {
    await db.insert(accessRequests).values({ id: newId(), name: name ?? email.split("@")[0], email, tokenHash: hashToken(token) });
  }
  jar.set(REQUEST_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
  redirect("/signin");
}
