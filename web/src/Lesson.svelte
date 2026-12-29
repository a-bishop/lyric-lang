<script lang="ts">
  import { getLesson, removeLesson, SignedOutError, type Lesson } from "./api";
  import Listen from "./Listen.svelte";
  import { answersKey, languageCode, listenLink, notesForLine, notesFrom, translatedTitle } from "./lesson";
  import Practice from "./Practice.svelte";

  const POLL_MS = 3000;
  const TABS = ["Lyrics", "Notes", "Practice"] as const;

  let { jobId, onSignedOut }: { jobId: string; onSignedOut: () => void } = $props();
  let lesson = $state<Lesson>();
  let error = $state("");
  let tab = $state<(typeof TABS)[number]>("Lyrics");
  let openLine = $state<number>();
  let removing = $state(false);
  let removeError = $state("");

  const code = $derived(lesson && languageCode(lesson.song.sourceLanguage));
  const listen = $derived(lesson && listenLink(lesson.song));
  const translation = $derived(lesson?.status === "complete" ? translatedTitle(lesson.song.title, lesson.concepts) : undefined);
  const notes = $derived(lesson?.status === "complete" ? notesFrom(lesson.concepts) : []);
  const lines = $derived(
    lesson?.song.lyrics.split("\n").map((text) => ({ text, notes: notesForLine(text, notes) })) ?? [],
  );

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

{#snippet noteCard(note: ReturnType<typeof notesFrom>[number])}
  <div class="note">
    <div class="heading">
      <h3 lang={code} dir="auto">{note.heading}</h3>
      <Listen {jobId} note={note.speech} name={note.heading} />
    </div>
    {#if note.label}<p class="label">{note.label}</p>{/if}
    <p>{note.body}</p>
    {#if note.speech.startsWith("grammar") && tab === "Notes"}<p class="quote" lang={code} dir="auto">{note.exampleLine}</p>{/if}
  </div>
{/snippet}

<main class="page tinted with-bar" data-language={code}>
  <a class="back" href="#songs">Songs</a>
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

    {#if lesson.status === "failed"}
      <p class="status">This lesson couldn't be written. <a href="#new">Try the song again</a>.</p>
    {:else if lesson.status !== "complete"}
      <p class="status" role="status">Writing your lesson. It usually takes under a minute.</p>
    {/if}

    {#if tab === "Lyrics"}
      <div class="lyrics" lang={code} dir="auto">
        {#each lines as line, i (i)}
          {#if line.notes.length > 0}
            <button class="line" aria-expanded={openLine === i} onclick={() => (openLine = openLine === i ? undefined : i)}>
              <span>{line.text}</span>
            </button>
            {#if openLine === i}
              <div class="notes" lang="en">
                {#each line.notes as note, n (n)}{@render noteCard(note)}{/each}
              </div>
            {/if}
          {:else}
            <p class="line">{line.text}</p>
          {/if}
        {/each}
      </div>
      {#if removeError}<p class="error" role="alert">{removeError}</p>{/if}
      <button class="secondary remove" onclick={remove} disabled={removing}>{removing ? "Removing…" : "Remove this song"}</button>
    {:else if lesson.status === "complete" && tab === "Notes"}
      <div class="notes">
        {#each notes as note, n (n)}{@render noteCard(note)}{/each}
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
