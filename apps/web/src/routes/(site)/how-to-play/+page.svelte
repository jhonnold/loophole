<script lang="ts">
  import LessonFigure from "$lib/components/LessonFigure.svelte";
  import PageHead from "$lib/components/PageHead.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import { breadcrumb } from "$lib/structured-data.ts";
  import { EXAMPLE } from "$lib/techniques/example.ts";
</script>

<PageHead
  title="How to play Slitherlink: rules and an example"
  description="The rules of Slitherlink in four lines, a small puzzle solved step by step with pictures, and answers to common questions."
  data={breadcrumb("How to play", "/how-to-play")}
/>

<SiteHeader />

<!-- What this page says about dailies, levels and accounts is in the PRD (FR-7, FR-12, FR-22): change
     it together with them. -->
<main class="auth">
  <h1>How to play Slitherlink</h1>
  <p>
    Slitherlink is a logic puzzle. You draw lines between dots until they make one closed loop. The
    numbers tell you how many lines go around them.
  </p>

  <h2>The rules</h2>
  <ol>
    <li>Draw lines along the edges between the dots, across or down.</li>
    <li>A number says how many of its four sides the loop uses: 0, 1, 2 or 3.</li>
    <li>A cell without a number can have any number of lines.</li>
    <li>All lines together make one closed loop. It never crosses itself, touches itself or branches.</li>
  </ol>

  <h2>An example</h2>
  <p>Step through the pictures. The dashed marks are the next move.</p>
  <div class="example"><LessonFigure frames={EXAMPLE} name="the example" /></div>

  <h2>Drawing on Loophole</h2>
  <p>
    Tap or click an edge to draw a line. Tap it again to make it a ×, and once more to clear it. Drag to
    draw several lines at once. A × means that the loop can't go there. You don't need them for the
    answer, but they help you see what is left.
  </p>

  <h2>Easy, medium and hard</h2>
  <ul>
    <li><b>Easy</b> puzzles need only the first techniques: a zero, a full dot, two 3s side by side.</li>
    <li><b>Medium</b> puzzles also need what a line does at the corner of a number, and which cells are inside the loop.</li>
    <li><b>Hard</b> puzzles can need every technique.</li>
  </ul>
  <p>The <a href="/techniques">techniques page</a> shows every one of these moves with pictures.</p>

  <h2>Questions</h2>
  <h3>Does a Slitherlink puzzle have only one solution?</h3>
  <p>A good one does. Loophole checks every puzzle before you see it, and each has exactly one.</p>
  <h3>Do I have to guess?</h3>
  <p>
    No. You can find each line by logic. If you are stuck, a hint shows the next line and the technique
    that leads to it. Only when none does, it takes a line from the solution.
  </p>
  <h3>When is there a new daily puzzle?</h3>
  <p>
    Every day at 00:00 UTC there is a new 5×5 and a new 10×10, the same for everyone. They are easy on
    Monday and Tuesday, medium from Wednesday to Friday and hard at the weekend.
  </p>
  <h3>Is Loophole free? Do I need an account?</h3>
  <p>
    It is free and has no ads. You can play every puzzle without an account. With one, your daily times are
    ranked and your progress follows you to other devices.
  </p>
  <h3>Does Slitherlink have other names?</h3>
  <p>
    Yes: Fences, Loop the Loop, Loopy and Takegaki are all the same puzzle. It comes from the Japanese
    puzzle publisher Nikoli.
  </p>

  <p><a href="/">Play today's puzzles</a></p>
</main>

<style>
  .example {
    padding: 14px 16px;
    background: var(--sheet);
    border: 2px solid var(--hairline);
    border-radius: 6px;
  }

  ol,
  ul {
    margin: 0 0 14px;
    padding-left: 20px;
    color: var(--ink-soft);
  }

  li {
    margin: 4px 0;
  }

  li b {
    color: var(--ink);
  }

  h3 {
    margin: 14px 0 4px;
    font-size: 16px;
  }
</style>
