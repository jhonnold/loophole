<script lang="ts">
  import { serializePuzzle } from "@loophole/core";
  import { onMount, untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { goto } from "$app/navigation";
  import { auth } from "$lib/auth/index.ts";
  import Book from "$lib/components/Book.svelte";
  import DailyPage from "$lib/components/DailyPage.svelte";
  import DayMark from "$lib/components/DayMark.svelte";
  import Desk from "$lib/components/Desk.svelte";
  import FirstTime from "$lib/components/FirstTime.svelte";
  import GuestImport from "$lib/components/GuestImport.svelte";
  import PageHead from "$lib/components/PageHead.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import StreakLine from "$lib/components/StreakLine.svelte";
  import type { DailySummary, DailyWeek, SavedBoard } from "$lib/daily/api.ts";
  import { type BoardSources, withBoards } from "$lib/daily/boards.ts";
  import { weekday, weekdayDate } from "$lib/daily/days.ts";
  import { daily } from "$lib/daily/index.ts";
  import { pageStatus } from "$lib/daily/view.ts";
  import { bookPath, dailyRefreshDue, dayToOpen, hasPage, neighbours, tabLabel } from "$lib/daily/week.ts";
  import { levelName, puzzleSource } from "$lib/puzzles/index.ts";
  import { searchParams } from "$lib/search-params.ts";
  import { aboutSite } from "$lib/structured-data.ts";
  import { dropProgress, inProgress, localBoard, type ProgressPage } from "$lib/sync/index.ts";

  const ABOUT =
    "Play Slitherlink free in your browser. A new 5×5 and 10×10 puzzle every day, each with exactly one solution, plus hints that teach the techniques. No account needed.";

  /** How many unsolved puzzles lie on the desk; the rest are on Puzzles. */
  const DESK_PUZZLES = 7;

  // The book of dailies (PhoneToday, PhoneGuest and WideToday artboards, PRD FR-22): a page per
  // day, or a spread from 900px, with the week's days as tabs. The open day is in the address.
  const wide = new MediaQuery("min-width: 900px");
  const guest = $derived($auth.status === "guest");
  const asked = $derived(searchParams().get("day"));

  // The week that is open: undefined at first, null when the server can't be reached. It stays up
  // while another week loads.
  let week = $state.raw<DailyWeek | null | undefined>(undefined);
  let open = $state("");
  let loading = $state(true);
  let loads = 0;
  // The player's boards by puzzle id: this device's copy, else the account's.
  let saves = $state.raw<Record<string, SavedBoard>>({});
  let summary = $state.raw<DailySummary | null>(null);
  let desk = $state.raw<ProgressPage | null>(null);
  let now = $state(Date.now());
  // When the week was last asked for, and when it last came (ms).
  let askedAt = 0;
  let loadedAt = $state(0);

  const sources: BoardSources = {
    local: localBoard,
    clues: async (id) => {
      const entry = await puzzleSource.get(id);
      return entry && serializePuzzle(entry.puzzle).clues;
    },
    guest: () => guest,
  };

  const turnTo = (path: string) =>
    void goto(path, { replaceState: true, keepFocus: true, noScroll: true });

  /** Opens `?day=`, asking for its week when it isn't the one that is open. */
  function show(day: string | null) {
    const to = week ? dayToOpen(week, day) : { kind: "load" as const };
    if (to.kind === "load") return void load(day);
    if (to.kind === "open") open = to.day;
    else if (week) turnTo("/");
  }

  async function load(day: string | null) {
    const token = ++loads;
    loading = true;
    askedAt = Date.now();
    const found = await daily.week(day ?? undefined);
    const boards = found.ok ? await withBoards(found.value, sources) : null;
    if (token !== loads) return;
    loading = false;
    // Turned to another day meanwhile: of use only if that day is in this week too.
    if (day !== asked && (!boards || dayToOpen(boards.week, asked).kind === "load")) return;
    if (found.ok && boards !== null) {
      // The streak and the desk move on with the day, and couldn't be read without the server.
      const behind = week === null || (week && week.today !== boards.week.today);
      loadedAt = Date.now();
      ({ week, saves } = boards);
      show(asked);
      if (behind) refreshMine();
    } else if (day !== null && !found.ok && [400, 404].includes(found.status)) {
      turnTo("/");
    } else {
      week = null;
    }
  }

  // Who the streak and the desk are for: a user's id or "guest", null until that is known.
  let loadedFor: string | null = null;

  async function refreshDesk() {
    const who = loadedFor;
    const found = await inProgress(DESK_PUZZLES);
    if (who === loadedFor) desk = found;
  }

  async function refreshStreak() {
    const who = loadedFor;
    const found = $auth.status === "user" ? await daily.summary($auth.user.id) : null;
    if (who === loadedFor) summary = found;
  }

  function refreshMine() {
    void refreshStreak();
    void refreshDesk();
  }

  async function putAway(puzzleId: string) {
    if (desk !== null) {
      desk = { items: desk.items.filter((p) => p.puzzleId !== puzzleId), total: desk.total - 1 };
    }
    // It may be an earlier daily in the open week.
    const { [puzzleId]: _, ...rest } = saves;
    saves = rest;
    await dropProgress(puzzleId);
  }

  $effect(() => {
    const day = asked;
    untrack(() => show(day));
  });

  onMount(() => {
    // New puzzles come out at 00:00 UTC (`nextAt`). The device's clock can run ahead of or behind
    // the server's, so once that time has passed, ask again every 30 s until the server answers
    // with the new day. It also asks every 30 s while the server is unreachable or one of today's
    // puzzles isn't ready yet.
    const tick = setInterval(() => {
      now = Date.now();
      if (dailyRefreshDue(week, now) && now - askedAt >= 30_000) void load(asked);
    }, 1000);
    return () => clearInterval(tick);
  });

  // The streak and the desk depend on who is logged in, so load them once that is known. The week
  // does too, but is asked for at once: the server knows who asks.
  $effect(() => {
    if ($auth.status === "loading") return;
    const who = $auth.status === "user" ? $auth.user.id : "guest";
    if (who === loadedFor) return;
    if (loadedFor !== null) untrack(() => void load(asked));
    loadedFor = who;
    summary = null;
    refreshMine();
  });

  /** A day's puzzles as the book shows them. */
  function rows(of: DailyWeek, day: DailyWeek["days"][number], sinceMs = 0) {
    return day.puzzles.map((puzzle) => {
      const saved = (puzzle.puzzleId === null ? null : saves[puzzle.puzzleId]) ?? null;
      const live = day.day === of.today;
      return { puzzle, saved, status: pageStatus({ puzzle, live, guest, saved, sinceMs }) };
    });
  }

  const tabs = $derived(
    (week?.days ?? []).map((d) => {
      // A guest's tabs have no marks: there is nothing to miss.
      const marks = week && !guest ? rows(week, d).map((r) => r.status.kind) : [];
      const ready = week ? hasPage(week, d.day) : false;
      return { key: d.day, ready, label: tabLabel(d, marks), level: d.level, marks };
    }),
  );

  const shown = $derived.by(() => {
    const day = week?.days.find((d) => d.day === open);
    if (!week || !day) return null;
    const puzzles = rows(week, day, Math.max(0, now - loadedAt));
    // Before 2026-12-30 a day had more than two: the first half goes on the left page.
    const half = Math.ceil(puzzles.length / 2);
    return {
      day: open,
      level: levelName(day.level),
      today: week.today,
      sheets: wide.current ? [puzzles.slice(0, half), puzzles.slice(half)] : [puzzles],
      msLeft: Math.max(0, Date.parse(week.nextAt) - now),
      ...neighbours(week, open),
    };
  });
</script>

<PageHead
  title="Slitherlink: free daily puzzles"
  description={ABOUT}
  data={aboutSite(ABOUT)}
/>
<!-- Asked for while the scripts still load. The fonts the prerendered page starts with slow those down,
     and this makes up for it (DECISIONS, "Pages that crawlers can read"). Not when coming back to Home
     within the app, which asks by itself and knows who is logged in. -->
<svelte:head>
  {#if $auth.status === "loading"}
    <link rel="preload" href="/api/daily/week" as="fetch" crossorigin="anonymous" />
    <link rel="preload" href="/api/session" as="fetch" crossorigin="anonymous" />
  {/if}
</svelte:head>

{#snippet sheet(i: number)}
  <div class="sheet">
    {#if week === null}
      {#if i === 0}<p>Couldn't reach the server. Daily puzzles need it, so try again later.</p>{/if}
    {:else if shown}
      {@const { sheets, ...day } = shown}
      <DailyPage {...day} puzzles={sheets[i] ?? []} part={!wide.current ? "whole" : i === 0 ? "left" : "right"} />
    {/if}
  </div>
{/snippet}

<SiteHeader broad />

<main class="page">
  <GuestImport
    dismissible
    onimported={() => {
      void refreshDesk();
      void load(asked);
    }}
  />

  <div class="head">
    <h1>{wide.current ? "Book of dailies" : "Dailies"}</h1>
    <a class="link" href="/standings">Standings</a>
    <div class="streak">
      {#if guest}
        <p>Draw one loop. Each number says how many of its sides the loop uses.</p>
      {:else if summary !== null}
        <StreakLine streak={summary.streak} week={summary.week} wide={wide.current} />
      {/if}
    </div>
  </div>

  <div aria-busy={loading}>
    <Book
      label="Book of dailies"
      {sheet}
      {tabs}
      tabsLabel="Days this week"
      {open}
      onopen={(day) => week && turnTo(bookPath(day, week.today))}
      side="right"
      wide={wide.current}
    >
      {#snippet tab(t)}
        <b>{wide.current ? weekdayDate(t.key, true) : weekday(t.key, true)}</b>
        {#if wide.current}<span class="tab-level">{levelName(t.level)}</span>{/if}
        {#if t.marks.length > 0}
          <!-- The narrow tabs have room for two marks a row. -->
          <span class="marks">{#each t.marks as kind, i (i)}<DayMark {kind} size={wide.current ? 22 : 16} />{/each}</span>
        {/if}
      {/snippet}
    </Book>
  </div>

  <!-- In the prerendered page too, but not seen until it is known that no player is logged in. -->
  {#if $auth.status !== "user"}
    <p class="about" class:pending={$auth.status === "loading"}>
      Loophole is a free place to play Slitherlink, the logic puzzle where numbers guide you to one
      closed loop. There are two new puzzles every day, and you can <a href="/puzzles">pick another or
      make a new one</a>. Each has exactly one solution. New here? Read <a href="/how-to-play">how to play</a>.
    </p>
  {/if}

  {#if guest}
    <FirstTime />
  {:else if desk !== null && desk.total > 0}
    <Desk page={desk} onputaway={putAway} />
  {/if}
</main>

<style>
  .page {
    max-width: 1200px;
    margin: 0 auto;
    padding: 12px 16px calc(18px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .page > :global(.offer) {
    margin: 0;
  }

  p {
    margin: 0;
    font-size: 15px;
    line-height: 1.4;
  }

  .about {
    max-width: 72ch;
  }

  .about.pending {
    visibility: hidden;
  }

  .about a {
    font-weight: 700;
    color: var(--ai);
    text-decoration: underline;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 24px;
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 28px;
    line-height: 1.1;
  }

  /* Its room is kept while the streak loads. */
  .streak {
    flex: 1 0 100%;
    min-height: 21px;
  }

  .link {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    font-size: 15px;
    font-weight: 700;
    color: var(--ai);
    text-decoration: underline;
  }

  .sheet {
    flex: 1 1 auto;
    min-height: 428px;
    padding: 14px 12px 4px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  b {
    font-size: 13px;
  }

  .tab-level {
    font-size: 13px;
  }

  .marks {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 2px;
  }

  @media (min-width: 900px) {
    .page {
      padding: 22px 24px 28px;
      gap: 26px;
    }

    .head {
      margin-bottom: -10px;
    }

    h1 {
      flex: 1 1 auto;
      font-size: 36px;
    }

    .streak {
      flex: 0 1 auto;
      order: 1;
    }

    .head .link {
      order: 2;
    }

    .sheet {
      min-height: 602px;
      padding: 22px 32px 14px;
      gap: 18px;
    }

    b {
      font-size: 16px;
    }

    .marks {
      justify-content: flex-start;
    }
  }
</style>
