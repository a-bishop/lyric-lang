<script lang="ts">
  import { signIn } from "./auth-client";
  import { EXAMPLES, loadExample } from "./examples";
  import { explainLines, languageCode } from "./lesson";
  import Lyrics from "./Lyrics.svelte";

  const TASTE_LINES = 2;

  let { onSignedIn }: { onSignedIn: () => void } = $props();
  let example = $state.raw(EXAMPLES[0]);
  let error = $state("");
  let busy = $state(false);

  async function enter() {
    busy = true;
    error = "";
    try {
      await signIn();
      onSignedIn();
    } catch (cause) {
      error = (cause as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<main class="page home">
  <div class="masthead">
    <strong>Lyric Lang</strong>
    <button class="secondary" disabled={busy} onclick={enter}>Sign in</button>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  <h1>Learn a language from songs you like</h1>
  <p class="empty">Pick a song in the language you're learning. Lyric Lang turns its lyrics into a lesson.</p>

  <section class="taste" data-language={languageCode(example.language)}>
    <fieldset>
      <legend>Try a line in:</legend>
      <div class="choices">
        {#each EXAMPLES as option (option.id)}
          <label class="chip"><input type="radio" name="example" value={option} bind:group={example} />{option.language}</label>
        {/each}
      </div>
    </fieldset>
    {#await loadExample(example) then { jobId, song, concepts }}
      <Lyrics {jobId} lines={explainLines(song.lyrics, concepts).slice(example.taste, example.taste + TASTE_LINES)} lang={languageCode(example.language)} />
      <p>Tap a line to see what it means and hear it. It's from “{song.title}”, {example.origin}.</p>
    {/await}
    <a class="primary" href="#lesson/{example.id}">Try the whole lesson</a>
  </section>

  <h2>How it works</h2>
  <ol class="steps">
    <li>Name a song or paste a link, and the app looks for the lyrics.</li>
    <li>Read it line by line, with translations, notes and recordings.</li>
    <li>Practice what you learned, and get your answers checked.</li>
  </ol>
  <p><a href="#help">More about how it works</a></p>

  <h2>Joining</h2>
  <p>Lyric Lang is invite-only for now. If someone sent you an invite link, open it to join.</p>
</main>
