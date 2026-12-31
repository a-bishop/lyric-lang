<script lang="ts">
  import { getLesson, removeLesson, setStarter, SignedOutError, type Lesson } from "./api";
  import { findExample } from "./examples";
  import { answersKey, explainLines, languageCode, listenLink, notesFrom, translatedTitle } from "./lesson";
  import Lyrics from "./Lyrics.svelte";
  import NoteCard from "./NoteCard.svelte";
  import Practice from "./Practice.svelte";

  const POLL_MS = 3000;
  const TABS = ["Lyrics", "Notes", "Practice"] as const;

  let {
    jobId,
    home = "songs",
    isOwner = false,
    onSignedOut,
  }: { jobId: string; home?: string; isOwner?: boolean; onSignedOut: () => void } = $props();
  const isExample = $derived(findExample(jobId) !== undefined);
  let lesson = $state<Lesson>();
  let error = $state("");
  let tab = $state<(typeof TABS)[number]>("Lyrics");
  let showTranslation = $state(false);
  let removing = $state(false);
  let removeError = $state("");
  let savingStarter = $state(false);
  let starterError = $state("");

  const code = $derived(lesson && languageCode(lesson.song.sourceLanguage));
  const listen = $derived(lesson && listenLink(lesson.song));
  const translation = $derived(lesson?.status === "complete" ? translatedTitle(lesson.song.title, lesson.concepts) : undefined);
  const notes = $derived(lesson?.status === "complete" ? notesFrom(lesson.concepts) : []);
  const lines = $derived(lesson ? explainLines(lesson.song.lyrics, lesson.status === "complete" ? lesson.concepts : undefined) : []);
  const translated = $derived(lines.some(({ translation }) => translation));

  $effect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    async function load() {
      let again = true;
      try {
        const next = await getLesson(jobId);
        if (stopped) return;
        lesson = next;
        error = "";
        again = next.status === "pending" || next.status === "processing";
      } catch (cause) {
        if (stopped) return;
        if (cause instanceof SignedOutError) return onSignedOut();
        error = (cause as Error).message;
      }
      if (again) timer = setTimeout(load, POLL_MS);
    }
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  });

  async function toggleStarter() {
    if (lesson?.status !== "complete") return;
    savingStarter = true;
    starterError = "";
    try {
      lesson.starter = (await setStarter(jobId, !lesson.starter)).starter;
    } catch (cause) {
      if (cause instanceof SignedOutError) onSignedOut();
      else starterError = (cause as Error).message;
    }
    savingStarter = false;
  }

  async function remove() {
    if (!confirm(`Remove “${lesson?.song.title}”? Its lesson and your answers go too.`)) return;
    removing = true;
    removeError = "";
    try {
      await removeLesson(jobId);
      localStorage.removeItem(answersKey(jobId));
      location.replace("#songs");
    } catch (cause) {
      if (cause instanceof SignedOutError) onSignedOut();
      else removeError = (cause as Error).message;
      removing = false;
    }
  }

  function show(next: (typeof TABS)[number]) {
    tab = next;
    scrollTo(0, 0);
  }
</script>

<main class="page tinted with-bar" data-language={code}>
  <a class="back" href="#{home}">{isExample ? "Back" : "Songs"}</a>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if lesson}
    <header>
      <h1 lang={code}>{lesson.song.title}</h1>
      {#if translation}<p class="translation" lang="en">{translation}</p>{/if}
      <p>{lesson.song.artist}</p>
      {#if listen}<p><a href={listen.href} target="_blank" rel="noreferrer">{listen.label}</a></p>{/if}
      {#if lesson.status === "complete" && lesson.concepts.songSummary}
        <details class="about">
          <summary>What it's about</summary>
          <p>{lesson.concepts.songSummary}</p>
        </details>
      {/if}
    </header>

    {#if isExample}
      <p class="aside">This is an example lesson. Read and listen, then try Practice.</p>
    {/if}

    {#if lesson.status === "failed"}
      <p class="status">This lesson couldn't be written. <a href="#new">Try the song again</a>.</p>
    {:else if lesson.status !== "complete"}
      <p class="status" role="status">Writing your lesson. It usually takes under a minute.</p>
    {/if}

    {#if tab === "Lyrics"}
      {#if translated}
        <div class="lyrics-tools">
          <p>Tap a line to see what it means.</p>
          <button class="secondary" aria-pressed={showTranslation} onclick={() => (showTranslation = !showTranslation)}>
            {showTranslation ? "Hide translation" : "Show translation"}
          </button>
        </div>
      {/if}
      <Lyrics {jobId} {lines} lang={code} {showTranslation} />
      {#if isOwner && lesson.status === "complete"}
        <button class="secondary remove" role="switch" aria-checked={lesson.starter === true} onclick={toggleStarter} disabled={savingStarter}>
          Show as a starter song: {lesson.starter ? "on" : "off"}
        </button>
        <p class="help">Starter songs are offered to everyone you invite, on the New lesson page.</p>
        {#if starterError}<p class="error" role="alert">{starterError}</p>{/if}
      {/if}
      {#if removeError}<p class="error" role="alert">{removeError}</p>{/if}
      {#if isExample}
        {#if home}
          <a class="primary remove" href={home === "songs" ? "#new" : `#${home}`}>{home === "songs" ? "Make your own lesson" : "Join to make your own"}</a>
        {:else}
          <p class="aside">You need an invite link to make lessons from your own songs.</p>
        {/if}
      {:else if isOwner}
        <button class="secondary remove" onclick={remove} disabled={removing}>{removing ? "Removing…" : "Remove this song"}</button>
      {/if}
    {:else if lesson.status === "complete" && tab === "Notes"}
      <div class="notes">
        {#each notes as note, n (n)}<NoteCard {jobId} {note} lang={code} showQuote={note.speech.startsWith("grammar")} />{/each}
        {#if lesson.concepts.culturalNotes.length > 0}
          <div class="note">
            <h3>About the song</h3>
            {#each lesson.concepts.culturalNotes as text, n (n)}<p>{text}</p>{/each}
          </div>
        {/if}
      </div>
    {:else if lesson.status === "complete"}
      <Practice {jobId} units={lesson.plan.units} lang={code} marks={lesson.answers} {onSignedOut} />
    {/if}
  {:else if !error}
    <p class="status">Loading…</p>
  {/if}
</main>

{#if lesson?.status === "complete"}
  <nav class="bar tabs" aria-label="Lesson">
    {#each TABS as name (name)}
      <button aria-current={tab === name ? "page" : undefined} onclick={() => show(name)}>{name}</button>
    {/each}
  </nav>
{/if}
