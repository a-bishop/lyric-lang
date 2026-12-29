<script lang="ts">
  import { createInvite } from "./api";
  import { signIn } from "./auth-client";
  import { EXAMPLE_ID } from "./example";

  let { onSignedIn }: { onSignedIn: () => void } = $props();
  let key = $state("");
  let error = $state("");
  let busy = $state(false);

  async function attempt(action: () => Promise<void>) {
    busy = true;
    error = "";
    try {
      await action();
    } catch (cause) {
      error = (cause as Error).message;
    } finally {
      busy = false;
    }
  }

  const useKey = () =>
    attempt(async () => {
      const { token } = await createInvite({ for: "me" }, key.trim());
      location.hash = `invite/${token}`;
    });
</script>

<main class="page sign-in">
  <h1>Lyric Lang</h1>
  <p>Learn a language from songs you like. You need an invite link to join.</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <button class="primary" disabled={busy} onclick={() => attempt(async () => { await signIn(); onSignedIn(); })}>
    Sign in with your passkey
  </button>
  <a class="secondary" href="#lesson/{EXAMPLE_ID}">Try an example</a>
  <details>
    <summary>Set up the owner account</summary>
    <form onsubmit={(event) => { event.preventDefault(); useKey(); }}>
      <label>API key <input type="password" autocomplete="off" bind:value={key} required /></label>
      <button class="secondary" disabled={busy}>Continue</button>
    </form>
  </details>
</main>
