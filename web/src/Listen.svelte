<script module lang="ts">
  // One player for the whole app, so starting a recording stops the one before it.
  const player = new Audio();
</script>

<script lang="ts">
  import { speechUrl } from "./api";

  let { jobId, note, name }: { jobId: string; note: string; name: string } = $props();
  let status = $state<"idle" | "loading" | "playing" | "failed">("idle");

  async function play() {
    // Phones only allow sound that starts directly from the tap, so the player loads the recording itself.
    const source = `${speechUrl(jobId, note)}#${crypto.randomUUID()}`;
    const mine = () => player.src.endsWith(source);
    status = "loading";
    player.src = source;
    player.onplaying = () => mine() && (status = "playing");
    const onEnd = () => {
      status = "idle";
      player.removeEventListener("ended", onEnd);
      player.removeEventListener("emptied", onEnd);
    };
    try {
      await player.play();
      if (!mine()) return onEnd();
      player.addEventListener("ended", onEnd);
      player.addEventListener("emptied", onEnd);
    } catch {
      status = mine() ? "failed" : "idle";
    }
  }
</script>

<button class="listen" onclick={play} disabled={status === "loading"} aria-label="Listen to {name}">
  {status === "loading" ? "Loading…" : status === "playing" ? "Playing" : status === "failed" ? "Try again" : "Listen"}
</button>
