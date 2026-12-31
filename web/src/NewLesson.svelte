<script lang="ts">
  import { CEFR_LEVELS, type CefrLevel, type LyricsMatch } from "../../src/types";
  import { createLesson, findLyrics, listStarters, openStarter, SignedOutError, type Starter } from "./api";
  import { detectLanguage, LANGUAGES } from "./language";
  import { languageCode } from "./lesson";

  const LEVELS: Record<CefrLevel, string> = {
    A1: "I'm new, or know a few words",
    A2: "I can manage simple, everyday phrases",
    B1: "I can have a basic conversation",
    B2: "I'm comfortable in most conversations",
    C1: "I'm fluent, and want the finer points",
    C2: "I'm close to a native speaker",
  };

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
  /** The song form is open, rather than the search. */
  let typing = $state(false);
  /** The form holds a song from the results, not the person's own text. */
  let chosen = $state(false);
  let error = $state("");
  let busy = $state(false);
  let starters = $state<Starter[]>([]);
  /** The starter song that was tapped, while its lesson is copied. */
  let opening = $state<string>();
  let startError = $state("");

  listStarters().then(
    (found) => (starters = found),
    () => {}, // The search works without them.
  );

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

  async function search() {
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
    // The person may have moved on while the search ran.
    if (matches?.length === 1 && !typing && location.hash === "#new") choose(matches[0]);
  }

  async function start({ jobId }: Starter) {
    opening = jobId;
    startError = "";
    try {
      const own = await openStarter(jobId);
      // The person may have moved on while the lesson was copied.
      if (!typing && location.hash === "#new") location.replace(`#lesson/${own.jobId}`);
    } catch (cause) {
      if (cause instanceof SignedOutError) onSignedOut();
      else startError = (cause as Error).message;
    }
    opening = undefined;
  }

  /** Adds a step to the browser's history, so that swiping back returns to the search. */
  function openForm() {
    typing = true;
    history.pushState({ songForm: true }, "");
    scrollTo(0, 0);
  }

  function choose(match: LyricsMatch) {
    ({ title, artist, lyrics } = match);
    picked = false;
    chosen = true;
    openForm();
  }

  function pasteOwn() {
    if (chosen) title = artist = lyrics = "";
    chosen = false;
    openForm();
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

<svelte:window onpopstate={({ state }) => (typing = state?.songForm === true)} />

<main class="page tinted" data-language={languageCode(language)}>
  {#if typing}
    <button class="back" onclick={() => history.back()}>{matches && matches.length > 1 ? "Back to the results" : "Back to search"}</button>
  {:else}
    <a class="back" href="#songs">Songs</a>
  {/if}
  <h1>New lesson</h1>
  {#if !typing}
    <p class="empty">Choose a song in the language you're learning. You'll get its translation, notes and exercises in about a minute.</p>
    <form onsubmit={(event) => { event.preventDefault(); search(); }}>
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
        <h2 class="results">{matches.length === 1 ? "Is it this one?" : "Which one is it?"}</h2>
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
    <button class="secondary own" onclick={pasteOwn}>Paste the lyrics myself</button>
    {#if starters.length > 0 && !matches && !searching}
      <h2 class="results">Or start with one of these</h2>
      <p class="help">These lessons are ready to open.</p>
      {#if startError}<p class="error" role="alert">{startError}</p>{/if}
      <ul class="picks">
        {#each starters as song (song.jobId)}
          <li>
            <button onclick={() => start(song)} disabled={opening !== undefined}>
              <strong>{song.title}</strong>
              <span>{song.artist}</span>
              <span>{opening === song.jobId ? "Opening…" : [song.sourceLanguage, song.learnerLevel].filter(Boolean).join(", ")}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    {#if chosen}<p class="empty">Check that this is the right song. If it isn't, go back.</p>{/if}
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
        <legend>How well do you know {language || "the language"}?</legend>
        <div class="choices levels">
          {#each CEFR_LEVELS as option (option)}
            <label class="chip"><input type="radio" name="level" value={option} bind:group={level} required /><strong>{option}</strong>{LEVELS[option]}</label>
          {/each}
        </div>
      </fieldset>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <button class="primary" disabled={busy}>{busy ? "Sending…" : "Make the lesson"}</button>
    </form>
  {/if}
</main>
