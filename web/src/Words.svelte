<script lang="ts">
  import type { WordMeaning } from "../../src/types";

  let { words, lang }: { words: WordMeaning[]; lang?: string } = $props();
</script>

{#if words.length > 0}
  <dl class="words">
    {#each words as { word, meaning }, i (i)}
      <div>
        <dt {lang} dir="auto">{word}</dt>
        <dd>{meaning}</dd>
      </div>
    {/each}
  </dl>
{/if}
