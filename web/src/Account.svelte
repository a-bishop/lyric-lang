<script lang="ts">
  import { encode } from "uqr";
  import { createInvite, SignedOutError, type InviteRequest } from "./api";
  import { signOut, type Person } from "./auth-client";

  let { person, onSignedOut }: { person: Person; onSignedOut: () => void } = $props();
  let friend = $state("");
  let link = $state("");
  let note = $state("");
  let copied = $state(false);
  let error = $state("");

  const qr = $derived(link ? encode(link, { border: 2 }) : undefined);
  const qrPath = $derived(
    qr?.data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("") ?? "",
  );

  async function invite(request: InviteRequest, text: string) {
    error = "";
    link = "";
    copied = false;
    try {
      const { token } = await createInvite(request);
      link = `${location.origin}/#invite/${token}`;
      note = text;
    } catch (cause) {
      if (cause instanceof SignedOutError) onSignedOut();
      else error = (cause as Error).message;
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(link);
    copied = true;
  }

  async function leave() {
    await signOut();
    onSignedOut();
  }
</script>

<main class="page">
  <a class="back" href="#songs">Songs</a>
  <h1>{person.name}</h1>
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  {#if link}
    <section class="link">
      <p>{note}</p>
      <svg viewBox="0 0 {qr?.size} {qr?.size}" role="img" aria-label="QR code for the link" shape-rendering="crispEdges">
        <path d={qrPath} />
      </svg>
      <button class="primary" onclick={copy}>{copied ? "Copied" : "Copy link"}</button>
      <button class="secondary" onclick={() => (link = "")}>Done</button>
    </section>
  {:else}
    <section class="link">
      <h2>Use another device</h2>
      <button class="secondary" onclick={() => invite({ for: "me" }, "Scan this with your other device. It works once, for an hour, and gives access to your account.")}>
        Make a device link
      </button>
    </section>
    {#if person.isOwner}
      <form onsubmit={(event) => { event.preventDefault(); invite({ for: "friend", name: friend }, `Send this to ${friend}. It works once, for a week.`); }}>
        <h2>Invite someone</h2>
        <p>They get their own songs and can make 5 lessons a day, which you pay for.</p>
        <label>Their name <input bind:value={friend} maxlength="100" required /></label>
        <button class="secondary">Make an invite link</button>
      </form>
    {/if}
    <section class="link"><button class="secondary" onclick={leave}>Sign out</button></section>
  {/if}
</main>
