# Spec 03: Contest Ledger

## 1. Goal

Record what actually happened in real rated contests, per problem, and compare it with practice. The question it answers: **"Where do contest conditions cost me time, and how much?"**

Practice sessions are self-paced and self-selected. A real contest is neither. Without a ledger, a 2x slowdown between the two is invisible.

---

## 2. Data sources (verify field names in the official Codeforces API docs)

| Purpose | Method | Fields used |
|---------|--------|-------------|
| Contest times per problem | `user.status?handle=H` | `contestId`, `problem.index`, `problem.rating`, `verdict`, `relativeTimeSeconds`, `author.participantType` |
| Rank and rating change | `user.rating?handle=H` | `contestId`, `contestName`, `rank`, `oldRating`, `newRating`, `ratingUpdateTimeSeconds` |
| Contest length and start | `contest.list` | `id`, `name`, `durationSeconds`, `startTimeSeconds` |

Notes:

- Keep only submissions with `author.participantType == "CONTESTANT"`. Ignore `PRACTICE`, `VIRTUAL`, `OUT_OF_COMPETITION`.
- `relativeTimeSeconds` is seconds since the contest started. Use it directly. No clock math needed.
- `problem.rating` can be missing for recent contests. Store `null` and backfill on a later sync from `cf_problemset_cache`.
- `user.rating` only lists rated contests. A contest with submissions but no rating row is shown as "unrated".

---

## 3. Calculations

For each contest, take the first `OK` submission per problem. Sort the solved problems by solve time.

```
solvedAtMin[i]     = relativeTimeSeconds of first OK for problem i / 60
incrementalMin[i]  = solvedAtMin[i] - solvedAtMin[i-1]     (i = 0: its own time)
nonOkBefore[i]     = non-OK submissions for problem i with relative time < solvedAtMin[i]
unusedMin          = durationSeconds / 60 - solvedAtMin[last]
```

**Incremental time is an approximation** of time spent on each problem. It overstates a problem when you read others first, and understates it when you solved out of order. Label it "approx." in the UI.

### Contest vs practice ratio, per rating bucket

```
bucket(r)  = round(problemRating / 100) * 100
contestMed = median(incrementalMin for solved problems in bucket)
practiceMed= median(activeMs / 60000 for cold-zone or cold-slow sessions in bucket, spec 01)
ratio      = contestMed / practiceMed
```

Only compute when both sides have **n >= 3**. Flag a bucket when `ratio >= 1.5`: "contest conditions cost about X times your practice time here." Possible causes: selection effect in practice, pressure, slow reading, poor problem ordering. The flag does not say which.

---

## 4. Data model

New storage keys (add to the schema in the README):

```ts
contest_ledger: {
  [contestId: string]: {
    contestId: number;
    name: string;
    startTimeSeconds: number;
    durationSeconds: number;
    rated: boolean;
    rank: number | null;
    oldRating: number | null;
    newRating: number | null;
    solved: Array<{
      index: string;               // "A", "B", ...
      rating: number | null;
      solvedAtMin: number;
      incrementalMin: number;
      nonOkBefore: number;
      sessionId: string | null;    // link to a HUD session if one exists (phase data)
    }>;
    attemptedUnsolved: Array<{ index: string; nonOk: number }>;
    unusedMin: number;
  }
};
ledger_last_sync: number | null;
```

Example row (values are illustrative only):

```json
{
  "contestId": 9999, "name": "Example Round (Div. 3)", "rated": true,
  "durationSeconds": 8100, "rank": 775, "oldRating": 1552, "newRating": 1568,
  "solved": [
    {"index":"A","rating":null,"solvedAtMin":6,"incrementalMin":6,"nonOkBefore":0},
    {"index":"B","rating":null,"solvedAtMin":18,"incrementalMin":12,"nonOkBefore":0}
  ],
  "attemptedUnsolved": [],
  "unusedMin": 24
}
```

---

## 5. Sync strategy

1. Trigger: dashboard open (if last sync > 6 h) and the existing `solve_history_sync` alarm.
2. Call `user.rating` once. Collect the `contestId` values missing from `contest_ledger`.
3. Call `user.status` once (paginate with `from` and `count` if the history is long). Group `CONTESTANT` submissions by `contestId`.
4. Call `contest.list` once and cache it for 24 h.
5. Build rows for the missing contests only. Existing rows are recalculated only if a field is `null` (for example, a missing problem rating).
6. Use the existing API client's backoff. Never run more than one sync at a time.

---

## 6. UI

### Dashboard: "Contests" tab, new section "Ledger"

| Date | Contest | Rank | Delta | Solved | Time to last solve | Unused |
|------|---------|------|-------|--------|--------------------|--------|

Expanding a row shows the per-problem table:

| Problem | Rating | Solved at | Incremental (approx.) | Non-OK before |
|---------|--------|-----------|-----------------------|---------------|

Summary cards:

- **Median incremental time by rating bucket** (last 10 contests).
- **Contest / practice ratio chart**, flagged buckets in red.
- **Unused minutes** (last 5 contests). Unused minutes with no problem left to attempt are fine. Unused minutes with unsolved solvable problems are a pacing signal.

### Optional 3b: SQI validation (do last)

For each rated contest with at least 3 SQI sessions in the 14 days before it: plot mean SQI against `newRating - oldRating`. Show Pearson r **only when n >= 8** and label it "weak evidence" (rating change is noisy and the sample is small). If r is near 0 across 8+ contests, treat SQI as practice comfort.

---

## 7. Edge cases

- Problem solved in two contests (rare; Div 1 and Div 2 versions): key by `(contestId, index)`.
- First solve of a contest is also its slowest: `incrementalMin` equals `solvedAtMin`; fine.
- Hacked or skipped solutions: use the last `OK`; if the API later changes the verdict, recompute on next sync.
- Contests where you registered but submitted nothing: no row.
- Unrated participation: row with `rated: false`, no rank, no rating delta.
- Missing `problem.rating`: `rating: null`, excluded from the bucket statistics.

---

## 8. Acceptance tests

| # | Case | Expected |
|---|------|----------|
| T1 | Cumulative solve times `[6, 18, 40, 74, 111]`, duration 135 | incremental `[6, 12, 22, 34, 37]`, unused `24` |
| T2 | Cumulative `[8, 14, 23, 39, 82]` | incremental `[8, 6, 9, 16, 43]` |
| T3 | Cumulative `[5, 14, 24, 38, 53]` | incremental `[5, 9, 10, 14, 15]` |
| T4 | Out-of-order input `[40, 6, 18]` | sorted first, incremental `[6, 12, 22]` |
| T5 | Practice-mode submission to the same problem after the contest | ignored (`PRACTICE`) |
| T6 | Bucket with 2 contest samples, 5 practice samples | no ratio shown |
| T7 | Bucket with `contestMed = 24`, `practiceMed = 14` | ratio 1.71, flagged |
| T8 | Contest present in `user.status` but not in `user.rating` | row with `rated: false` |
| T9 | Problem rating missing, later available | row updated on next sync |
