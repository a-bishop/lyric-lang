<script lang="ts">
  import { createInvite } from "./api";

  let key = $state("");
  let error = $state("");
  let busy = $state(false);

  async function useKey() {
    busy = true;
    error = "";
    try {
      const { token } = await createInvite({ for: "me" }, key.trim());
      location.hash = `invite/${token}`;
    } catch (cause) {
      error = (cause as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<main class="page">
  <a class="back" href="#songs">Back</a>
  <h1>Set up the owner account</h1>
  <p class="empty">For the person who runs this site.</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <form onsubmit={(event) => { event.preventDefault(); useKey(); }}>
    <label>API key <input type="password" autocomplete="off" bind:value={key} required /></label>
    <button class="primary" disabled={busy}>Continue</button>
  </form>
</main>
