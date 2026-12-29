<script lang="ts">
  import { listLessons, SignedOutError, type JobSummary } from "./api";
  import { EXAMPLE_ID } from "./example";
  import { languageCode } from "./lesson";

  let { onSignedOut }: { onSignedOut: () => void } = $props();
  let lessons = $state<JobSummary[]>();
  let error = $state("");

  async function load() {
    error = "";
    try {
      lessons = await listLessons();
    } catch (cause) {
      if (cause instanceof SignedOutError) onSignedOut();
      else error = "Couldn't load your lessons. Check your connection.";
    }
  }
  load();

  const describe = ({ status, learnerLevel, score }: JobSummary) =>
    status === "complete" ? (score ? `${score.right} of ${score.total} right` : (learnerLevel ?? "")) : status === "failed" ? "Didn't work" : "Being written";
</script>

<main class="page with-bar">
  <nav class="top"><a class="back" href="#account">Account</a><a class="back" href="#help">How it works</a></nav>
  <h1>Songs</h1>
  {#if error}
    <p class="error" role="alert">{error}</p>
    <button class="secondary" onclick={load}>Try again</button>
  {:else if lessons?.length === 0}
    <p class="empty">Learn a language from songs you like. Pick a song, and get its translation, notes on its phrases and exercises.</p>
    <div class="actions start">
      <a class="primary" href="#new">Make your first lesson</a>
      <a class="secondary" href="#lesson/{EXAMPLE_ID}">Try an example</a>
    </div>
  {:else if lessons}
    <ul class="songs">
      {#each lessons as lesson (lesson.jobId)}
        <li>
          <a class="song" data-language={languageCode(lesson.sourceLanguage)} href="#lesson/{lesson.jobId}">
            <strong>{lesson.title}</strong>
            <span>{lesson.artist}</span>
            <span class="state">{describe(lesson)}</span>
          </a>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">Loading your songs…</p>
  {/if}
</main>
{#if lessons?.length !== 0}<div class="bar"><a class="primary" href="#new">New lesson</a></div>{/if}
