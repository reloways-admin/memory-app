import { NextResponse, type NextRequest } from "next/server";
import { isDemo } from "@/lib/demo";
import { LANG_COOKIE } from "@/lib/i18n";
import { isLang } from "@/lib/i18n/messages";

/**
 * The demo in the language its visitor chose on the product's own page (site/index.html links to
 * /demo?lang=…, app/demo sends it here): kept on this device the way the globe keeps it
 * (app/actions.ts setLanguage), then back to the door without the question, so a later change of
 * language there is not undone by the link. Only in demo mode.
 */
export function GET(request: NextRequest) {
  if (!isDemo()) return new NextResponse("Not found", { status: 404 });
  const response = NextResponse.redirect(new URL("/demo", request.url));
  const lang = request.nextUrl.searchParams.get("to");
  if (isLang(lang)) response.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 365 * 24 * 60 * 60, sameSite: "lax" });
  return response;
}
