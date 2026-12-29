<script lang="ts">
  import { getLesson, SignedOutError, type Lesson } from "./api";
  import { languageCode, notesForLine, notesFrom } from "./lesson";
  import Practice from "./Practice.svelte";

  const POLL_MS = 3000;
  const TABS = ["Lyrics", "Notes", "Practice"] as const;

  let { jobId, onSignedOut }: { jobId: string; onSignedOut: () => void } = $props();
  let lesson = $state<Lesson>();
  let error = $state("");
  let tab = $state<(typeof TABS)[number]>("Lyrics");
  let openLine = $state<number>();

  const code = $derived(lesson && languageCode(lesson.song.sourceLanguage));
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

  function show(next: (typeof TABS)[number]) {
    tab = next;
    scrollTo(0, 0);
  }
</script>

{#snippet noteCard(note: ReturnType<typeof notesFrom>[number])}
  <div class="note">
    <h3 lang={code}>{note.heading}</h3>
    {#if note.label}<p class="label">{note.label}</p>{/if}
    <p>{note.body}</p>
  </div>
{/snippet}

<main class="page tinted with-bar" data-language={code}>
  <a class="back" href="#songs">Songs</a>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if lesson}
    <header>
      <h1 lang={code}>{lesson.song.title}</h1>
      <p>{lesson.song.artist}</p>
    </header>

    {#if lesson.status === "failed"}
      <p class="status">This lesson couldn't be written. <a href="#new">Try the song again</a>.</p>
    {:else if lesson.status !== "complete"}
      <p class="status" role="status">Writing your lesson. It usually takes under a minute.</p>
    {/if}

    {#if tab === "Lyrics"}
      <div class="lyrics" lang={code}>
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
      <Practice {jobId} units={lesson.plan.units} lang={code} />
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
