import "server-only";
import { APIError, betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // Email verification needs an email provider; not part of the MVP.
    requireEmailVerification: false,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh the expiry once a day of use
  },
  rateLimit: {
    // In-memory limits suit the single-server deployment. Better Auth enables
    // them in production by default; the stricter rules below guard sign-in
    // and sign-up against password guessing and mass account creation.
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
  advanced: {
    // Secure cookies whenever the app is served over HTTPS (production).
    useSecureCookies: process.env.BETTER_AUTH_URL?.startsWith("https://") ?? false,
  },
  databaseHooks: {
    user: {
      create: {
        // Server-side validation of the display name (Better Auth already
        // validates the email format and password length).
        before: async (user) => {
          const name = typeof user.name === "string" ? user.name.trim() : "";
          if (name.length < 1 || name.length > 100) {
            throw new APIError("BAD_REQUEST", { message: "Enter your name (up to 100 characters)" });
          }
          return { data: { ...user, name, email: user.email.trim().toLowerCase() } };
        },
      },
    },
  },
  // nextCookies must be last: it lets server actions set auth cookies.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
