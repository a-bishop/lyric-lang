<script lang="ts">
  import type { LearningUnit } from "../../src/types";
  import { parseChoices } from "./lesson";

  let { jobId, units, lang }: { jobId: string; units: LearningUnit[]; lang?: string } = $props();

  // The parent remounts this for each lesson, so the first jobId is the only one.
  // svelte-ignore state_referenced_locally
  const storageKey = `answers:${jobId}`;
  const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as { answers?: string[]; index?: number };

  const exercises = $derived(units.flatMap((unit) => unit.exercises.map((exercise) => ({ ...exercise, unit: unit.title }))));
  let answers = $state<string[]>(saved.answers ?? []);
  let index = $state(saved.index ?? 0);
  let hintShown = $state(false);
  let answerShown = $state(false);

  const exercise = $derived(exercises[index]);
  const choices = $derived(exercise.type === "multiple-choice" ? parseChoices(exercise.prompt) : undefined);

  $effect(() => localStorage.setItem(storageKey, JSON.stringify({ answers, index })));

  function go(next: number) {
    index = next;
    hintShown = false;
    answerShown = false;
    scrollTo(0, 0);
  }
</script>

<section class="practice">
  <p class="progress">{index + 1} of {exercises.length}: {exercise.unit}</p>
  <h2>{choices?.question ?? exercise.prompt}</h2>

  {#if choices}
    <div class="options">
      {#each choices.options as option (option.letter)}
        <label class="chip">
          <input type="radio" name="answer" value={option.letter} bind:group={answers[index]} />{option.text}
        </label>
      {/each}
    </div>
  {:else}
    <label>
      Your answer
      <textarea rows="3" {lang} spellcheck="false" autocapitalize="sentences" bind:value={answers[index]}></textarea>
    </label>
  {/if}

  {#if hintShown}<p class="hint">{exercise.hint}</p>{/if}
  {#if answerShown}
    <div class="note" role="status">
      <h3>{choices ? "Answer" : "One good answer"}</h3>
      <p {lang}>{exercise.answer}</p>
    </div>
  {/if}

  <div class="actions">
    {#if exercise.hint && !hintShown && !answerShown}
      <button class="secondary" onclick={() => (hintShown = true)}>Hint</button>
    {/if}
    {#if !answerShown}
      <button class="primary" onclick={() => (answerShown = true)}>Show answer</button>
    {:else if index < exercises.length - 1}
      <button class="primary" onclick={() => go(index + 1)}>Next exercise</button>
    {:else}
      <p>That was the last one.</p>
    {/if}
    {#if index > 0}<button class="secondary" onclick={() => go(index - 1)}>Previous</button>{/if}
  </div>
</section>
