<script lang="ts">
  import type { LearningUnit, MarkedAnswer } from "../../src/types";
  import { checkAnswer, SignedOutError } from "./api";
  import { answersKey, hasOneAnswer, parseChoices } from "./lesson";

  const VERDICTS = { right: "Right", nearly: "Nearly right", wrong: "Not yet" };

  interface Props {
    jobId: string;
    units: LearningUnit[];
    lang?: string;
    /** Marks so far. New ones are added here, so they survive a change of tab. */
    marks: MarkedAnswer[];
    onSignedOut: () => void;
  }
  let { jobId, units, lang, marks, onSignedOut }: Props = $props();

  // The parent remounts this for each lesson, so the first values are the only ones.
  // svelte-ignore state_referenced_locally
  const storageKey = answersKey(jobId);
  const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as { answers?: string[]; index?: number };

  const exercises = $derived(units.flatMap((unit) => unit.exercises.map((exercise) => ({ ...exercise, unit: unit.title }))));
  let answers = $state<string[]>(saved.answers ?? []);
  // svelte-ignore state_referenced_locally
  for (const { exercise, answer } of marks) answers[exercise] ??= answer;
  let index = $state(saved.index ?? 0);
  let hintShown = $state(false);
  let answerShown = $state(false);
  let checking = $state(false);
  let error = $state("");

  /** Undefined on the score screen, which comes after the last exercise. */
  const exercise = $derived(exercises.at(index));
  const choices = $derived(exercise?.type === "multiple-choice" ? parseChoices(exercise.prompt) : undefined);
  const answer = $derived(answers[index]?.trim() ?? "");
  const mark = $derived(marks.find((candidate) => candidate.exercise === index && candidate.answer === answer));

  const verdictOf = (position: number) => marks.find((candidate) => candidate.exercise === position)?.verdict;

  const left = $derived(
    exercises.map(({ prompt }, i) => ({ i, prompt, verdict: verdictOf(i) })).filter(({ verdict }) => verdict !== "right"),
  );

  $effect(() => localStorage.setItem(storageKey, JSON.stringify({ answers, index })));

  function go(next: number) {
    index = next;
    hintShown = false;
    answerShown = false;
    error = "";
    scrollTo(0, 0);
  }

  async function check() {
    const position = index;
    checking = true;
    error = "";
    try {
      const result = await checkAnswer(jobId, position, answer);
      const previous = marks.findIndex((candidate) => candidate.exercise === position);
      marks.splice(previous === -1 ? marks.length : previous, 1, result);
    } catch (cause) {
      if (cause instanceof SignedOutError) onSignedOut();
      else if (index === position) error = (cause as Error).message;
    }
    checking = false;
  }
</script>

{#if exercise}
  <section class="practice">
    <p class="progress">{index + 1} of {exercises.length}: {exercise.unit}</p>
    <h2>{choices?.question ?? exercise.prompt}</h2>

    {#if choices}
      <div class="options">
        {#each choices.options as option (option.letter)}
          <label class="chip">
            <input type="radio" name="answer" value={option.letter} bind:group={answers[index]} disabled={checking} />
            <strong>{option.letter}</strong>{option.text}
          </label>
        {/each}
      </div>
    {:else}
      <label>
        Your answer
        <textarea rows="3" maxlength="2000" {lang} dir="auto" spellcheck="false" autocapitalize="sentences" readonly={checking} bind:value={answers[index]}
        ></textarea>
      </label>
    {/if}

    {#if hintShown}<p class="hint">{exercise.hint}</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div role="status">
      {#if mark}
        <div class="note">
          <h3>{VERDICTS[mark.verdict]}</h3>
          {#if mark.correction}<p {lang} dir="auto">{mark.correction}</p>{/if}
          {#if mark.feedback}<p>{mark.feedback}</p>{/if}
        </div>
      {/if}
    </div>
    {#if answerShown}
      <div class="note" role="status">
        <h3>{hasOneAnswer(exercise) ? "Answer" : "One good answer"}</h3>
        <p {lang} dir="auto">{exercise.answer}</p>
      </div>
    {/if}

    <div class="actions">
      {#if !mark}
        <button class="primary" onclick={check} disabled={checking || !answer}>{checking ? "Checking…" : "Check my answer"}</button>
      {/if}
      {#if mark || answerShown}
        <button class={mark ? "primary" : "secondary"} onclick={() => go(index + 1)}>
          {index < exercises.length - 1 ? "Next exercise" : "See your score"}
        </button>
      {/if}
      {#if exercise.hint && !hintShown && !answerShown && mark?.verdict !== "right"}
        <button class="secondary" onclick={() => (hintShown = true)}>Hint</button>
      {/if}
      {#if !answerShown && !(mark && choices)}
        <button class="secondary" onclick={() => (answerShown = true)}>Show answer</button>
      {/if}
      {#if index > 0}<button class="secondary" onclick={() => go(index - 1)}>Previous</button>{/if}
    </div>
  </section>
{:else}
  <section class="practice">
    <h2 class="score">{exercises.length - left.length} of {exercises.length} right</h2>
    {#if left.length === 0}
      <p>You got everything right.</p>
    {:else}
      <p>Go back to any you missed or skipped.</p>
      <ul class="picks">
        {#each left as { i, prompt, verdict } (i)}
          <li>
            <button onclick={() => go(i)}>
              <strong>{i + 1}. {verdict ? VERDICTS[verdict] : "Not checked"}</strong>
              <span>{parseChoices(prompt)?.question ?? prompt}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <div class="actions"><button class="secondary" onclick={() => go(0)}>Back to the first exercise</button></div>
  </section>
{/if}
