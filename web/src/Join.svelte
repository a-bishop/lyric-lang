<script lang="ts">
  import { join, type Person } from "./auth-client";

  let { invite, person, onJoined }: { invite: string; person?: Person; onJoined: () => void } = $props();
  let error = $state("");
  let busy = $state(false);

  async function create() {
    busy = true;
    error = "";
    try {
      await join(invite);
      onJoined();
    } catch (cause) {
      error = (cause as Error).message;
      busy = false;
    }
  }
</script>

<main class="page sign-in">
  {#if person}
    <h1>You're already in</h1>
    <p>You're signed in as {person.name}, so this link hasn't been used. It's still good for another device or person.</p>
    <a class="primary" href="#songs">Go to your songs</a>
  {:else}
    <h1>Welcome</h1>
    <p>Create a passkey to sign in with your face, fingerprint or screen lock. There's no password to remember.</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <button class="primary" disabled={busy} onclick={create}>Create passkey</button>
    <p><a href="#songs">I already have a passkey</a></p>
  {/if}
</main>
