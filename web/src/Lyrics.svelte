<script lang="ts">
  import type { LineHelp } from "./lesson";
  import NoteCard from "./NoteCard.svelte";
  import Words from "./Words.svelte";

  let { jobId, lines, lang, showTranslation = false }: { jobId: string; lines: LineHelp[]; lang?: string; showTranslation?: boolean } = $props();
  let openLine = $state<number>();
</script>

<div class="lyrics" {lang} dir="auto">
  {#each lines as line, i (i)}
    {#if line.notes.length > 0 || line.translation}
      <button class={["line", { noted: line.notes.length > 0 }]} aria-expanded={openLine === i} onclick={() => (openLine = openLine === i ? undefined : i)}>
        <span>{line.text}</span>
      </button>
      {#if showTranslation && line.translation}<p class="line-translation" lang="en">{line.translation}</p>{/if}
      {#if openLine === i}
        <div class="notes" lang="en">
          {#if (line.translation && !showTranslation && !line.noteTranslates) || (line.notes.length === 0 && line.words.length > 0)}
            <div class="note">
              {#if line.translation && !showTranslation}<p class="meaning">{line.translation}</p>{/if}
              {#if line.notes.length === 0}<Words words={line.words} {lang} />{/if}
            </div>
          {/if}
          {#each line.notes as note, n (n)}<NoteCard {jobId} {note} {lang} />{/each}
          {#if line.notes.length > 0 && line.words.length > 0}
            <div class="note">
              <h3>Other words in this line</h3>
              <Words words={line.words} {lang} />
            </div>
          {/if}
        </div>
      {/if}
    {:else}
      <p class="line">{line.text}</p>
    {/if}
  {/each}
</div>
