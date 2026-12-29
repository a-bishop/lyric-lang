<script lang="ts">
  import { CEFR_LEVELS, type CefrLevel, type LyricsMatch } from "../../src/types";
  import { createLesson, findLyrics, SignedOutError } from "./api";
  import { detectLanguage, LANGUAGES } from "./language";
  import { languageCode } from "./lesson";

  let { onSignedOut }: { onSignedOut: () => void } = $props();
  const rememberedLevel = (name: string) => (localStorage.getItem(`level:${name}`) as CefrLevel | null) ?? undefined;

  const lastLanguage = localStorage.getItem("language") ?? LANGUAGES[0];
  let language = $state(lastLanguage);
  let level = $state(rememberedLevel(lastLanguage));
  /** The person picked the language, so detection only advises. */
  let picked = $state(false);
  let detected = $state<string>();
  let naming = $state(false);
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

  const options = $derived(
    [...new Set([...LANGUAGES, detected, naming ? undefined : language])].filter((name) => name && name !== "English") as string[],
  );

  function setLanguage(name: string) {
    language = name;
    level = rememberedLevel(name);
    naming = false;
  }

  function pick(name: string) {
    picked = true;
    setLanguage(name);
  }

  function nameAnother() {
    picked = true;
    naming = true;
    language = "";
    level = undefined;
  }

  $effect(() => {
    const text = lyrics;
    let stale = false;
    detectLanguage(text).then(
      (name) => {
        if (stale) return;
        detected = name;
        if (name && name !== "English" && !picked) setLanguage(name);
      },
      () => {}, // Without detection, the person can still pick.
    );
    return () => (stale = true);
  });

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
    picked = false;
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
      <label>Song <input bind:value={title} maxlength="300" required /></label>
      <label>Artist <input bind:value={artist} maxlength="300" /></label>
      <label>Lyrics <textarea bind:value={lyrics} dir="auto" rows="9" maxlength="20000" required spellcheck="false"></textarea></label>
      <fieldset>
        <legend>Language</legend>
        <div class="choices">
          {#each options as option (option)}
            <label class="chip">
              <input type="radio" name="language" checked={!naming && language === option} onchange={() => pick(option)} />
              {option}
            </label>
          {/each}
          <label class="chip"><input type="radio" name="language" checked={naming} onchange={nameAnother} />Another</label>
        </div>
        {#if naming}
          <label class="name">Which language? <input bind:value={language} maxlength="50" required autocorrect="off" /></label>
        {/if}
        <div role="status">
          {#if detected === "English"}
            <p class="help">These lyrics look English. Lessons are explained in English, so use a song in the language you're learning.</p>
          {:else if detected && detected !== language && !naming}
            <p class="help">These lyrics look like {detected}.</p>
          {:else if !LANGUAGES.includes(language)}
            <p class="help">Lessons are tested in {LANGUAGES.slice(0, -1).join(", ")} and {LANGUAGES.at(-1)}. Others can have more mistakes.</p>
          {/if}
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
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <button class="primary" disabled={busy}>{busy ? "Sending…" : "Make the lesson"}</button>
    </form>
  {/if}
</main>
