<script lang="ts">
  import { CEFR_LEVELS, type CefrLevel } from "../../src/types";
  import { createLesson, SignedOutError } from "./api";
  import { languageCode, LANGUAGES } from "./lesson";

  let { onSignedOut }: { onSignedOut: () => void } = $props();
  const rememberedLevel = (name: string) => (localStorage.getItem(`level:${name}`) as CefrLevel | null) ?? undefined;

  const lastLanguage = LANGUAGES.find((name) => name === localStorage.getItem("language")) ?? LANGUAGES[0];
  let language = $state(lastLanguage);
  let level = $state(rememberedLevel(lastLanguage));
  let title = $state("");
  let artist = $state("");
  let lyrics = $state("");
  let error = $state("");
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    try {
      const { jobId } = await createLesson({
        title,
        artist: artist.trim() || "Unknown",
        lyrics,
        sourceLanguage: language,
        targetLanguage: "English",
        learnerLevel: level,
      });
      localStorage.setItem("language", language);
      if (level) localStorage.setItem(`level:${language}`, level);
      location.replace(`#lesson/${jobId}`);
    } catch (cause) {
      if (cause instanceof SignedOutError) onSignedOut();
      else error = (cause as Error).message;
      busy = false;
    }
  }
</script>

<main class="page tinted" data-language={languageCode(language)}>
  <a class="back" href="#songs">Songs</a>
  <h1>New lesson</h1>
  <form onsubmit={submit}>
    <fieldset>
      <legend>Language</legend>
      <div class="choices">
        {#each LANGUAGES as option (option)}
          <label class="chip">
            <input type="radio" name="language" value={option} bind:group={language} onchange={() => (level = rememberedLevel(option))} />
            {option}
          </label>
        {/each}
      </div>
    </fieldset>
    <fieldset>
      <legend>Your level</legend>
      <div class="choices levels">
        {#each CEFR_LEVELS as option (option)}
          <label class="chip"><input type="radio" name="level" value={option} bind:group={level} required />{option}</label>
        {/each}
      </div>
      <p class="help">A1 is a beginner, C2 is close to a native speaker.</p>
    </fieldset>
    <label>Song <input bind:value={title} maxlength="300" required /></label>
    <label>Artist <input bind:value={artist} maxlength="300" /></label>
    <label>Lyrics <textarea bind:value={lyrics} rows="9" maxlength="20000" required spellcheck="false"></textarea></label>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <button class="primary" disabled={busy}>{busy ? "Sending…" : "Make the lesson"}</button>
  </form>
</main>
