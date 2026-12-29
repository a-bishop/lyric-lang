<script lang="ts">
  import { CEFR_LEVELS, type CefrLevel, type LyricsMatch } from "../../src/types";
  import { createLesson, findLyrics, SignedOutError } from "./api";
  import { languageCode, LANGUAGES } from "./lesson";

  let { onSignedOut }: { onSignedOut: () => void } = $props();
  const rememberedLevel = (name: string) => (localStorage.getItem(`level:${name}`) as CefrLevel | null) ?? undefined;

  const lastLanguage = LANGUAGES.find((name) => name === localStorage.getItem("language")) ?? LANGUAGES[0];
  let language = $state(lastLanguage);
  let level = $state(rememberedLevel(lastLanguage));
  let title = $state("");
  let artist = $state("");
  let lyrics = $state("");
  let query = $state("");
  let matches = $state<LyricsMatch[]>();
  /** The link that was searched for, kept with the lesson. */
  let songUrl = $state<string>();
  let searching = $state(false);
  let searchError = $state("");
  let typing = $state(false);
  let error = $state("");
  let busy = $state(false);

  async function search(event: SubmitEvent) {
    event.preventDefault();
    searching = true;
    searchError = "";
    matches = undefined;
    try {
      ({ matches, songUrl } = await findLyrics(query));
    } catch (cause) {
      if (cause instanceof SignedOutError) onSignedOut();
      else searchError = (cause as Error).message;
    }
    searching = false;
  }

  function choose(match: LyricsMatch) {
    ({ title, artist, lyrics } = match);
    typing = true;
  }

  function searchAgain() {
    typing = false;
    matches = undefined;
    songUrl = undefined;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    try {
      const { jobId } = await createLesson({
        title,
        artist: artist.trim() || "Unknown",
        lyrics,
        songUrl,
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
  {#if !typing}
    <form onsubmit={search}>
      <label>
        Song and artist, or a YouTube or Spotify link
        <input bind:value={query} maxlength="1000" required enterkeyhint="search" autocorrect="off" />
      </label>
      {#if searchError}<p class="error" role="alert">{searchError}</p>{/if}
      <button class="primary" disabled={searching}>{searching ? "Searching…" : "Find the lyrics"}</button>
    </form>
    <div role="status">
      {#if matches?.length === 0}
        <p class="status">No lyrics found. Try just the song name, or paste the lyrics yourself.</p>
      {:else if matches}
        <h2 class="results">Which one is it?</h2>
        <ul class="picks">
          {#each matches as match, i (i)}
            <li>
              <button onclick={() => choose(match)}>
                <strong>{match.title}</strong>
                <span>{match.artist}</span>
                <span class="first-line">{match.lyrics.split("\n", 1)[0]}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
    <button class="secondary own" onclick={() => (typing = true)}>Paste the lyrics myself</button>
  {:else}
    <button class="secondary own" onclick={searchAgain}>Search for a song</button>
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
  {/if}
</main>
