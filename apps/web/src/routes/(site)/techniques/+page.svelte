<script lang="ts">
  import { LEVELS, type Level, RULE_TEXT, RULE_TITLE } from "@loophole/core";
  import LessonFigure from "$lib/components/LessonFigure.svelte";
  import PageHead from "$lib/components/PageHead.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import { levelName } from "$lib/puzzles/source.ts";
  import { breadcrumb } from "$lib/structured-data.ts";
  import { LESSONS } from "$lib/techniques/lessons.ts";

  const LEVEL_JP: Record<Level, string> = { easy: "初級", medium: "中級", hard: "上級" };
  const LEVEL_TEXT: Record<Level, string> = {
    easy: "You can solve every easy puzzle with these techniques alone.",
    medium: "Medium puzzles also need these techniques. They show what a line does at the corner of a number, and which cells are inside the loop.",
    hard: "Hard puzzles can need every technique. Sometimes you must try a move and see if it breaks a rule.",
  };

  const levels = LEVELS.map((level) => ({ level, lessons: LESSONS.filter((l) => l.level === level) }));
</script>

<PageHead
  title="Slitherlink techniques, easy to hard"
  description="Learn how to solve Slitherlink with pictures, one technique at a time: zeros, corners, 3s side by side, inside and outside, and more."
  data={breadcrumb("Techniques", "/techniques")}
/>

<SiteHeader />

<main class="page">
  <h1>Techniques</h1>
  <p class="intro">
    In Slitherlink you draw one loop along the edges between the dots. The loop never crosses or touches itself. A number
    says how many of its four sides the loop uses. If a cell has no number, the loop can use any number
    of its sides. If you know that the loop doesn't use an edge, mark the edge with a ×.
  </p>
  <p class="intro">
    Each technique below forces one move. The easiest techniques come first. Step through the pictures:
    the shaded part is the reason, and the dashed part is the move. If the puzzle is new to you, start
    with <a href="/how-to-play">how to play</a>.
  </p>

  <nav class="contents" aria-label="Techniques">
    {#each levels as { level, lessons } (level)}
      <div>
        <a class="level-link" href="#{level}">{levelName(level)}</a>
        <ul>
          {#each lessons as l (l.rule)}
            <li><a href="#{l.rule}">{RULE_TITLE[l.rule]}</a></li>
          {/each}
        </ul>
      </div>
    {/each}
  </nav>

  {#each levels as { level, lessons } (level)}
    <section class="level" id={level} aria-labelledby="{level}-h">
      <h2 id="{level}-h">{levelName(level)} <span class="jp">{LEVEL_JP[level]}</span></h2>
      <p class="soft">{LEVEL_TEXT[level]}</p>
      {#each lessons as l (l.rule)}
        <section class="technique" id={l.rule} aria-labelledby="{l.rule}-h">
          <h3 id="{l.rule}-h">{RULE_TITLE[l.rule]}</h3>
          <p class="text">{RULE_TEXT[l.rule]}</p>
          <LessonFigure frames={l.frames} name={RULE_TITLE[l.rule]} />
        </section>
      {/each}
    </section>
  {/each}
</main>

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 16px 16px calc(24px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 32px;
    line-height: 1.15;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 24px;
  }

  h3 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 20px;
    line-height: 1.2;
  }

  .jp {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .intro,
  .text {
    margin: 0;
    font-size: 15px;
    line-height: 1.5;
  }

  .intro a {
    font-weight: 700;
    color: var(--ai);
    text-decoration: underline;
  }

  .soft {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
  }

  .contents {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    background: var(--sheet);
    border: 2px solid var(--hairline);
    border-radius: 6px;
  }

  .level-link {
    font-weight: 700;
  }

  .contents ul {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 0 14px;
    font-size: 14px;
  }

  .contents li a {
    display: inline-block;
    padding: 4px 0;
    color: var(--ink-soft);
    text-decoration: underline;
    text-decoration-color: var(--hairline);
    text-underline-offset: 3px;
  }

  .level {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-top: 14px;
    border-top: 2px solid var(--ink);
  }

  /* A technique's card (Techniques artboard). */
  .technique {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    background: var(--sheet);
    border: 2px solid var(--hairline);
    border-radius: 6px;
    scroll-margin-top: 12px;
  }

  /* A technique opened from a hint's link stands out. */
  .technique:target {
    border-color: var(--ai);
  }
</style>
