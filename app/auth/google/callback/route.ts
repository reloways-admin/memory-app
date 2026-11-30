import { decodeIdToken } from "arctic";
import { and, eq, isNull } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { REQUEST_COOKIE, startSession } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { accessRequests, members } from "@/lib/db/schema";
import { GOOGLE_STATE, GOOGLE_VERIFIER, googleClient, googleEnabled } from "@/lib/google";
import { hashToken, newId, newToken } from "@/lib/ids";

/**
 * Back from Google. A verified address that belongs to a member signs this device in. Any other
 * address becomes a request to come in (with the name Google gives), for an admin to approve.
 */
export async function GET(request: Request) {
  if (!googleEnabled()) redirect("/signin");
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const jar = await cookies();
  const savedState = jar.get(GOOGLE_STATE)?.value;
  const verifier = jar.get(GOOGLE_VERIFIER)?.value;
  jar.delete(GOOGLE_STATE);
  jar.delete(GOOGLE_VERIFIER);
  if (!code || !state || !savedState || !verifier || state !== savedState) redirect("/signin?google=failed");

  let email: string | null = null;
  let name: string | null = null;
  try {
    const tokens = await (await googleClient()).validateAuthorizationCode(code, verifier);
    // The token came straight from Google's token endpoint over TLS, so its claims can be read as they are.
    const claims = decodeIdToken(tokens.idToken()) as { email?: string; email_verified?: boolean; name?: string };
    if (claims.email && claims.email_verified) {
      email = claims.email.trim().toLowerCase();
      name = claims.name?.trim().slice(0, 80) || null;
    }
  } catch {
    redirect("/signin?google=failed");
  }
  if (!email) redirect("/signin?google=failed");

  const db = await getDb();
  const member = (await db.select({ id: members.id }).from(members).where(and(eq(members.email, email), isNull(members.revokedAt))).limit(1))[0];
  if (member) {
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
