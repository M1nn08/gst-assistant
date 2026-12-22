import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** The signed-in session for this request, or null. Deduplicated per request. */
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

const getBusinessByUserId = cache(async (userId: string) => {
  return prisma.business.findUnique({ where: { userId } });
});

/** For pages and server actions: redirects to sign-in when signed out. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session.user;
}

/** For pages and server actions: also redirects to onboarding when there is no business yet. */
export async function requireBusiness() {
  const user = await requireUser();
  const business = await getBusinessByUserId(user.id);
  if (!business) redirect("/onboarding");
  return { user, business };
}

/** The signed-in user's business, or null (no session or no business yet). */
export async function getCurrentBusiness() {
  const session = await getSession();
  if (!session) return null;
  return getBusinessByUserId(session.user.id);
}

/**
 * For API route handlers, which must answer with a status code rather than
 * redirect. Returns the business or a ready-made error response.
 */
export async function requireBusinessForApi() {
  const session = await getSession();
  if (!session) {
    return { error: Response.json({ error: "Not signed in" }, { status: 401 }) } as const;
  }
  const business = await getBusinessByUserId(session.user.id);
  if (!business) {
    return { error: Response.json({ error: "Create your business profile first" }, { status: 403 }) } as const;
  }
  return { user: session.user, business } as const;
}
