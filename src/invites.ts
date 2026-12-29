import { and, eq, gt, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { nanoid } from "nanoid";
import { user } from "./db/auth-schema";
import { invites } from "./db/schema";

const HOUR_MS = 60 * 60 * 1000;
export const DEVICE_LINK_MS = HOUR_MS;
export const FRIEND_LINK_MS = 7 * 24 * HOUR_MS;

/** Only a hash is stored, so reading the database does not reveal usable links. */
async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const isOpen = (tokenHash: string) =>
  and(eq(invites.tokenHash, tokenHash), isNull(invites.usedAt), gt(invites.expiresAt, new Date()));

export async function createInvite(
  db: DrizzleD1Database,
  { userId, name, validMs }: { userId: string; name: string; validMs: number },
): Promise<{ token: string; expiresAt: Date }> {
  const token = nanoid(32);
  const expiresAt = new Date(Date.now() + validMs);
  await db.insert(invites).values({ tokenHash: await hashToken(token), userId, name, expiresAt, createdAt: new Date() });
  return { token, expiresAt };
}

export async function findInvite(db: DrizzleD1Database, token: string) {
  const [invite] = await db.select().from(invites).where(isOpen(await hashToken(token)));
  return invite;
}

/** Uses up the invite and makes sure its account exists. Returns false if the invite was not open. */
export async function redeemInvite(db: DrizzleD1Database, token: string, userId: string): Promise<boolean> {
  const now = new Date();
  // A single update, so two people opening the same link cannot both use it.
  const [invite] = await db
    .update(invites)
    .set({ usedAt: now })
    .where(and(isOpen(await hashToken(token)), eq(invites.userId, userId)))
    .returning();
  if (!invite) return false;

  // Better Auth requires a unique email. This address can never receive mail.
  const email = `${userId.toLowerCase()}-${nanoid(8).toLowerCase()}@users.invalid`;
  await db
    .insert(user)
    .values({ id: userId, name: invite.name, email, emailVerified: false, createdAt: now, updatedAt: now })
    .onConflictDoNothing({ target: user.id });
  return true;
}
