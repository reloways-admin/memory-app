import { generateCodeVerifier, generateState } from "arctic";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GOOGLE_INTENT, GOOGLE_STATE, GOOGLE_VERIFIER, googleClient, googleEnabled, isInviteToken } from "@/lib/google";

/**
 * Off to Google's sign-in, with a state and a PKCE verifier kept for ten minutes. `?invite=<token>`
 * comes from an invitation page (the Google address joins that invitation); `?link=me` from My
 * settings (the Google address becomes the signed-in member's own).
 */
export async function GET(request: Request) {
  if (!googleEnabled()) redirect("/signin");
  const params = new URL(request.url).searchParams;
  const invite = params.get("invite");
  const intent = isInviteToken(invite) ? `invite:${invite}` : params.get("link") === "me" ? "link" : null;
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url = (await googleClient()).createAuthorizationURL(state, verifier, ["openid", "email", "profile"]);
  url.searchParams.set("prompt", "select_account");
  const jar = await cookies();
  const options = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 };
  jar.set(GOOGLE_STATE, state, options);
  jar.set(GOOGLE_VERIFIER, verifier, options);
  if (intent) jar.set(GOOGLE_INTENT, intent, options);
  else jar.delete(GOOGLE_INTENT);
  redirect(url.toString());
}
