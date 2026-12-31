<script lang="ts">
  import { currentPerson, type Person } from "./auth-client";
  import Account from "./Account.svelte";
  import { findExample } from "./examples";
  import Home from "./Home.svelte";
  import HowItWorks from "./HowItWorks.svelte";
  import Join from "./Join.svelte";
  import Lesson from "./Lesson.svelte";
  import LessonList from "./LessonList.svelte";
  import NewLesson from "./NewLesson.svelte";
  import Setup from "./Setup.svelte";

  let route = $state(location.hash.slice(1));
  let person = $state<Person>();
  let loaded = $state(false);
  let error = $state("");

  async function load() {
    error = "";
    try {
      person = await currentPerson();
      loaded = true;
    } catch (cause) {
      error = (cause as Error).message;
    }
  }
  load();

  /** Kept so that someone who looks around before joining can get back to their invite. */
  let invite = $state(location.hash.startsWith("#invite/") ? location.hash.slice(1) : undefined);
  const home = $derived(person ? "songs" : (invite ?? ""));

  /** "example" is in links shared when there was only one. */
  const example = $derived(findExample(route === "lesson/example" ? "example-pt" : route.replace("lesson/", "")));

  const onSignedOut = () => (person = undefined);

  async function onJoined() {
    await load();
    location.replace("#songs");
  }

  function onhashchange() {
    route = location.hash.slice(1);
    if (route.startsWith("invite/")) invite = route;
    scrollTo(0, 0);
  }
</script>

<svelte:window {onhashchange} />

{#if error}
  <main class="page">
    <p class="error" role="alert">{error}</p>
    <button class="secondary" onclick={load}>Try again</button>
  </main>
{:else if loaded && route.startsWith("invite/")}
  <Join invite={route.slice("invite/".length)} {person} {onJoined} />
{:else if loaded && route === "help"}
  <HowItWorks {home} />
{:else if loaded && example}
  {#key example}
    <Lesson jobId={example.id} {home} {onSignedOut} />
  {/key}
{:else if loaded && !person && route === "setup"}
  <Setup />
{:else if loaded && !person}
  <Home onSignedIn={load} />
{:else if person}
  {#if route === "new"}
    <NewLesson {onSignedOut} />
  {:else if route === "account"}
    <Account {person} {onSignedOut} />
  {:else if route.startsWith("lesson/")}
    {#key route}
      <Lesson jobId={route.slice("lesson/".length)} canRemove={person.isOwner} {onSignedOut} />
    {/key}
  {:else}
    <LessonList {onSignedOut} />
  {/if}
{/if}
