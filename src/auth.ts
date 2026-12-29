import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, getSessionFromCtx } from "better-auth/api";
import { drizzle } from "drizzle-orm/d1";
import * as authSchema from "./db/auth-schema";
import type { Env } from "./env";
import { findInvite, redeemInvite } from "./invites";

const DAY_SECONDS = 24 * 60 * 60;

/** Accounts have passkeys only. The first passkey of an account can only be registered with an invite. */
export function createAuth(env: Env, origin: string) {
  if (!env.BETTER_AUTH_SECRET) throw new Error("BETTER_AUTH_SECRET is not set");
  const db = drizzle(env.DB);

  return betterAuth({
    appName: "Lyric Lang",
    baseURL: origin,
    basePath: "/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "sqlite", schema: authSchema }),
    session: { expiresIn: 60 * DAY_SECONDS, updateAge: DAY_SECONDS },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    telemetry: { enabled: false },
    plugins: [
      passkey({
        rpID: new URL(origin).hostname,
        rpName: "Lyric Lang",
        origin,
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        registration: {
          requireSession: false,
          resolveUser: async ({ context }) => {
            const invite = context ? await findInvite(db, context) : undefined;
            if (!invite) throw new APIError("FORBIDDEN", { message: "This link has expired or was already used." });
            return { id: invite.userId, name: invite.name };
          },
          afterVerification: async ({ ctx, context, user }) => {
            // Someone already signed in is adding a passkey to their own account.
            if (await getSessionFromCtx(ctx)) return;

            if (!context || !(await redeemInvite(db, context, user.id))) {
              throw new APIError("FORBIDDEN", { message: "This link has expired or was already used." });
            }
          },
        },
      }),
    ],
  });
}
