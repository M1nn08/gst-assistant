import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Optimistic check only: sends visitors without a session cookie to sign-in
// before any rendering. Every page, server action and API route still checks
// the real session (src/lib/session.ts), because a cookie can be forged.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/invoices/:path*", "/upload/:path*", "/onboarding/:path*", "/business/:path*", "/ledger/:path*"],
};
