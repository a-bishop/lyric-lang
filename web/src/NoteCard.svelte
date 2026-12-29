<script lang="ts">
  import type { Note } from "./lesson";
  import Listen from "./Listen.svelte";
  import Words from "./Words.svelte";

  let { jobId, note, lang, showQuote = false }: { jobId: string; note: Note; lang?: string; showQuote?: boolean } = $props();
</script>

<div class="note">
  <div class="heading">
    <h3 {lang} dir="auto">{note.heading}</h3>
    <Listen {jobId} note={note.speech} name={note.heading} />
  </div>
  {#if note.meaning}<p class="meaning">{note.meaning}</p>{/if}
  {#if note.label}<p class="label">{note.label}</p>{/if}
  <p>{note.body}</p>
  {#if showQuote}<p class="quote" {lang} dir="auto">{note.quote}</p>{/if}
  <Words words={note.words} {lang} />
</div>
