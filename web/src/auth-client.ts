import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/svelte";

const client = createAuthClient({ basePath: "/auth", plugins: [passkeyClient()] });

export interface Person {
  name: string;
  isOwner: boolean;
}

export async function currentPerson(): Promise<Person | undefined> {
  const { data, error } = await client.getSession();
  if (error) throw new Error("Couldn't reach the server. Check your connection.");
  return data ? { name: data.user.name, isOwner: data.user.id === "owner" } : undefined;
}

export async function signIn(): Promise<void> {
  const { error } = await client.signIn.passkey();
  if (error) throw new Error("That didn't work. If this device is new, open an invite link on it first.");
}

/** Registers a passkey for the account the invite was made for, and signs in. */
export async function join(invite: string): Promise<void> {
  const result = await client.passkey.addPasskey({ context: invite, createSession: true });
  if (result.error) throw new Error(result.error.message ?? "That didn't work. Try again.");
}

export async function signOut(): Promise<void> {
  await client.signOut();
}
