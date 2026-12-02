<script lang="ts">
  import { weekdayLetter } from "../daily/days.ts";

  interface Props {
    streak: number;
    /** The last seven days, oldest first; the last one is today. */
    week: readonly { readonly day: string; readonly finished: boolean }[];
    /** One line under Home's heading (HomeV2 artboard) rather than a card (HomeV2Desktop). */
    inline?: boolean;
  }

  let { streak, week, inline = false }: Props = $props();
</script>

<!-- The streak (PRD FR-24): the count, then the last seven days, a 完 for each day with a finished
     daily and a dashed box for today until it has one. Phones show it as a line under the heading,
     wide screens as a card with the weekday letters. -->
<section class="streak" class:inline aria-label="Streak">
  <div class="count">
    <span class="number">{streak}</span>
    <span class="label">day streak</span>
  </div>
  <ol class="week">
    {#each week as d, i (d.day)}
      {@const today = i === week.length - 1}
      <li>
        {#if d.finished}
          <span class="box done" aria-hidden="true">完</span>
        {:else}
          <span class="box" class:today aria-hidden="true"></span>
        {/if}
        {#if !inline}<span class="day" class:today aria-hidden="true">{weekdayLetter(d.day)}</span>{/if}
        <span class="visually-hidden">{d.day}: {d.finished ? "solved" : "not solved"}</span>
      </li>
    {/each}
  </ol>
</section>

<style>
  .streak {
    background: var(--sheet);
    border: 2px solid var(--ink);
    border-radius: 6px;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .count {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .number {
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 36px;
    line-height: 1;
  }

  .label {
    font-size: 15px;
    font-weight: 700;
  }

  .week {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 4px;
  }

  .week li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }

  .box {
    width: 28px;
    height: 28px;
    border: 2px solid transparent;
    border-radius: 6px;
  }

  .box.done {
    border-color: var(--shu);
    color: var(--shu);
    font-family: var(--font-display);
    font-size: 15px;
    font-weight: 900;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .box.today {
    border: 2px dashed var(--pencil);
  }

  .day {
    font-size: 11px;
    color: var(--ink-soft);
  }

  .day.today {
    font-weight: 700;
    color: var(--ink);
  }

  /* The line under the heading: "12 day streak" and seven small boxes. */
  .inline {
    margin-top: 4px;
    padding: 0;
    background: none;
    border: 0;
    flex-direction: row;
    align-items: center;
  }

  .inline .count {
    gap: 4px;
  }

  .inline .number {
    font-size: 20px;
  }

  .inline .week {
    display: flex;
  }

  .inline .box {
    width: 22px;
    height: 22px;
    border-radius: 5px;
  }

  .inline .box.done {
    font-size: 11px;
  }
</style>
