<script lang="ts">
  import { EXAMPLE_ID } from "./example";

  let { home }: { home: string } = $props();
</script>

<main class="page">
  <a class="back" href="#{home}">Back</a>
  <h1>How it works</h1>
  <p class="empty">You learn a language from songs you like.</p>
  <ol class="steps">
    <li>
      <h2>Pick a song</h2>
      <p>Choose one in the language you're learning. Type its name or paste a YouTube or Spotify link, and the app looks for the lyrics. If it can't find them, paste them yourself.</p>
    </li>
    <li>
      <h2>Read it line by line</h2>
      <p>Your lesson is ready in about a minute. Tap any line to see what it means. Highlighted lines have notes on their phrases, and you can listen to each phrase.</p>
    </li>
    <li>
      <h2>Practice</h2>
      <p>Fill in blanks, translate and write sentences of your own. Your answers are checked, and there's usually more than one right answer.</p>
    </li>
  </ol>
  <p class="aside">Lessons are written by AI, so a note can be wrong now and then.</p>
  <div class="actions"><a class="primary" href="#lesson/{EXAMPLE_ID}">Try an example</a></div>
</main>
