<script lang="ts">
  import { EXAMPLES } from "./examples";
  import { languageCode } from "./lesson";
</script>

<div>
  <p>Try an example lesson in:</p>
  <div class="choices">
    {#each EXAMPLES as { id, language } (id)}
      <a class="chip" data-language={languageCode(language)} href="#lesson/{id}">{language}</a>
    {/each}
  </div>
</div>
