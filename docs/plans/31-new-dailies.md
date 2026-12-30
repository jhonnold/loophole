# WT31 `new-dailies` — implementation plan

Branch `feat/new-dailies`, on main after WT30. The second half of phase 1 in `29-public-launch.md` (New dailies). PRD: FR-22, FR-29, §14 questions 1 and 6. DECISIONS: the two WT31 entries.

## Goal

Each UTC day has a Small 5×5 and a Regular 10×10, in place of the 7×7, 10×10, 20×20 and 40×40.

| Days (UTC) | Level of both |
|---|---|
| Monday, Tuesday | easy |
| Wednesday to Friday | medium |
| Saturday, Sunday | hard |

1. **Server**:
   - `managers/daily-manager.ts`: `DAILY_SIZES`, and `dailyLevel(day)` in place of a level per size. An earlier day lists the sizes stored for it.
   - `adapters/tasks/run-task.ts`: a daily is generated again, from a seed that follows from the first, until it needs its level.
   - The stock, health report, metrics and alerts read `DAILY_SIZES` and need no change. No migration, and no change to core.
2. **Web**:
   - `lib/daily/days.ts`: the two sizes. The old sizes keep their names for past dailies.
   - Home shows the two covers side by side at every width.
   - Leaderboards: a level under All time, opening on today's.
   - Solved: Next is the next larger daily size, and "All-time board" opens that board.
3. **Tests**: every weekday's level, a stocked week, an earlier day's old sizes, 150 dailies that all grade at their level, and the level choice in `daily.e2e.ts`. The daily stand-in now serves `tiny-5`.

Out of scope: Today as a book and the Standings page (phase 3).

## Rollout on the internal site

- The 5×5s are made at the worker's first check after the deploy.
- 10×10s already stocked, today's and up to two days ahead, stay hard and say so. The weekday levels start after them.
- Today's 7×7, 20×20 and 40×40 leave Home at once. Their pages open again the next day, when the day is an earlier one.
