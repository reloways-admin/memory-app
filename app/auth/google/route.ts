import { generateCodeVerifier, generateState } from "arctic";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GOOGLE_STATE, GOOGLE_VERIFIER, googleClient, googleEnabled } from "@/lib/google";

/** Off to Google's sign-in, with a state and a PKCE verifier kept for ten minutes. */
export async function GET() {
  if (!googleEnabled()) redirect("/signin");
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url = (await googleClient()).createAuthorizationURL(state, verifier, ["openid", "email", "profile"]);
  url.searchParams.set("prompt", "select_account");
  const jar = await cookies();
  const options = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 };
  jar.set(GOOGLE_STATE, state, options);
  jar.set(GOOGLE_VERIFIER, verifier, options);
  redirect(url.toString());
}
