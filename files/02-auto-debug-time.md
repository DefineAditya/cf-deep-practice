# Spec 02: Automatic Think / Implement / Debug Split

## 1. Goal

Phase 2 currently lumps "writing the code" and "fixing the code" together. They have different causes and different cures:

- **Implement** time is slow when you lack fluency (templates, data-structure code you cannot write from memory).
- **Debug** time is high when ideas were not tested before coding (edge cases, off-by-one, overflow, wrong greedy).

Derive the split automatically from submission timestamps. **No extra button is required.**

---

## 2. Definitions

For each attempt (one pass through Phase 1 then Phase 2):

| Term | Definition |
|------|------------|
| `think` | Phase 1 duration (already tracked), pauses excluded |
| `p2Start` | Moment "I have the logic" was clicked |
| `firstSub` | Timestamp of the first submission for this problem at or after `p2Start - 60 s` |
| `ac` | Timestamp of the first `OK` submission (if any) |
| `implement` | `firstSub - p2Start` (pauses excluded) |
| `debug` | If `firstSub` is `OK`: `0`. Else if `ac` exists: `ac - firstSub`. Else (no AC): `attemptEnd - firstSub`. Pauses excluded. |
| `wrongLogic` | If the attempt was marked "Logic was wrong" (`phase1Correct = false`): **all** of Phase 2 time goes here instead of `implement` and `debug` |
| `debugShare` | `debug / (implement + debug)`, or `null` if the denominator is 0 |

Session totals are the sums over attempts.

### Verdict classification

| Verdict | Counts as |
|---------|-----------|
| `OK` | success |
| `WRONG_ANSWER`, `TIME_LIMIT_EXCEEDED`, `MEMORY_LIMIT_EXCEEDED`, `RUNTIME_ERROR`, `IDLENESS_LIMIT_EXCEEDED` | non-OK (`nonOkCount`) |
| `COMPILATION_ERROR` | counted separately (`ceCount`); it still counts as a submission for `firstSub`, but not toward SQI's `N_WA` (unchanged) |
| `TESTING`, `SKIPPED`, `CHALLENGED`, `PARTIAL`, `REJECTED` | ignored |

### What the numbers mean (and do not)

- `debug` includes judge queue time (seconds to a minute or two). Acceptable.
- Local testing before the first submission is counted as `implement`. You cannot see it from the API.
- `debug` measures "time from first submit to AC". If you fix a bug in 2 minutes and then think for 15 more minutes about a TLE, all 17 count as debug. That is intended: it is time lost after you believed you were done.

---

## 3. Data model changes

### `SessionRecord` (all nullable)

```ts
implementMs: number | null;
debugMs: number | null;
wrongLogicMs: number | null;
nonOkCount: number | null;
ceCount: number | null;
firstSubmitAt: number | null;   // ms epoch (from CF creationTimeSeconds * 1000)
acAt: number | null;
pausedIntervals: Array<[number, number]>;  // [startMs, endMs] pairs; needed to subtract pauses
timingFlags: string[];          // e.g. ["clock_skew", "reconcile_gap"]
```

---

## 4. Algorithm

```js
// utils/timing.js (pure functions)

export function overlapMs(aStart, aEnd, pauses) {
  let total = 0;
  for (const [ps, pe] of pauses) {
    const s = Math.max(aStart, ps), e = Math.min(aEnd, pe);
    if (e > s) total += e - s;
  }
  return total;
}

export function span(start, end, pauses) {
  return Math.max(0, (end - start) - overlapMs(start, end, pauses));
}

const NON_OK = new Set(["WRONG_ANSWER","TIME_LIMIT_EXCEEDED","MEMORY_LIMIT_EXCEEDED",
                        "RUNTIME_ERROR","IDLENESS_LIMIT_EXCEEDED"]);

export function splitAttempt(a, subs, pauses, attemptEnd) {
  // a: { p1Start, p2Start, phase1Correct }
  // subs: [{ t (ms), verdict }] for this problem, sorted by t
  const flags = [];
  const think = span(a.p1Start, a.p2Start, pauses);
  const cand = subs.filter(s => s.t >= a.p2Start - 60000);
  if (cand.length === 0) {
    const open = span(a.p2Start, attemptEnd, pauses);
    return { think, implement: a.phase1Correct === false ? 0 : open, debug: 0,
             wrongLogic: a.phase1Correct === false ? open : 0, nonOk: 0, ce: 0, flags };
  }
  const first = cand[0];
  if (first.t < a.p2Start) flags.push("clock_skew");
  const firstT = Math.max(first.t, a.p2Start);
  const ac = cand.find(s => s.verdict === "OK");
  const end = ac ? ac.t : attemptEnd;

  let implement = span(a.p2Start, firstT, pauses);
  let debug = (first.verdict === "OK") ? 0 : span(firstT, end, pauses);
  let wrongLogic = 0;
  if (a.phase1Correct === false) { wrongLogic = implement + debug; implement = 0; debug = 0; }

  const upToEnd = cand.filter(s => s.t <= end);
  return {
    think, implement, debug, wrongLogic,
    nonOk: upToEnd.filter(s => NON_OK.has(s.verdict)).length,
    ce: upToEnd.filter(s => s.verdict === "COMPILATION_ERROR").length,
    flags
  };
}

export function reconcile(sessionActiveMs, parts) {
  const sum = parts.think + parts.implement + parts.debug + parts.wrongLogic;
  return Math.abs(sum - sessionActiveMs) <= 60000;  // else add flag "reconcile_gap"
}
```

### Where to run it

- At session end (AC, gave up, abandoned): collect this problem's submissions from the data the `submission_poll` alarm already fetches, run `splitAttempt` per attempt, sum, and save.
- Store `pausedIntervals` whenever the HUD or contest runner pauses and resumes. Contest mode already excludes pause time; reuse those timestamps.

---

## 5. UI

### Dashboard

Replace "Phase Split vs Rating" (two stacked segments) with **four**: Think / Implement / Debug / Wrong-logic. Use **medians** per rating tier, not means. Add:

- KPI: `Median debug share` (last 20 AC sessions).
- Flag a session "debug-heavy" if `debugShare > 0.35` (configurable).
- Table: top 5 tags by median debug share.

### HUD end-of-session summary

`Think 18 min | Implement 9 | Debug 3 | Wrong logic 0 | non-OK 1`

### Contest debrief export (button in contest summary)

Copies a markdown table so it can be pasted straight into a debrief:

```
| Problem | Rating | Think | Implement | Debug | Non-OK |
|---------|--------|-------|-----------|-------|--------|
| A | 800 | 3 | 3 | 0 | 0 |
```

---

## 6. Edge cases

- **Clock skew.** CF timestamps are server time; `p2Start` is local. A first submission up to 60 s before `p2Start` is accepted and flagged `clock_skew` (implement = 0). Older than that: the submission belongs to an earlier attempt and is ignored.
- **Resubmission after a long pause.** Pause overlap is subtracted from every span.
- **Multiple attempts in one session.** Compute per attempt; each attempt ends at the next attempt's `p1Start`, the AC time, or the session end.
- **No submissions at all.** All Phase 2 time is `implement` (or `wrongLogic` if the attempt was marked wrong). `debug = 0`.
- **Problem submitted in a different tab or contest page.** Match by `contestId + index`, not by URL.
- **API gaps (rate limit, delayed polls).** If the submission list is incomplete at session end, set a flag `incomplete_subs` and recompute on the next sync instead of guessing.

---

## 7. Acceptance tests

Times in minutes from `p1Start = 0`, `p2Start = 10`.

| # | Case | think | implement | debug | wrongLogic | nonOk |
|---|------|-------|-----------|-------|------------|-------|
| T1 | First submit at 22 is WA, AC at 30 | 10 | 12 | 8 | 0 | 1 |
| T2 | First submit at 22 is AC | 10 | 12 | 0 | 0 | 0 |
| T3 | As T1 but paused 24-26 | 10 | 12 | 6 | 0 | 1 |
| T4 | Two attempts: attempt 1 (p2Start 10, marked wrong, ends 20), attempt 2 (p1Start 20, p2Start 25, first submit 31 AC) | 10 + 5 | 6 | 0 | 10 | 0 |
| T5 | No submissions, session ends at 40 | 10 | 30 | 0 | 0 | 0 |
| T6 | First submission 30 s before `p2Start` | flag `clock_skew`, implement 0 | | | | |
| T7 | First submission 5 min before `p2Start` | ignored (belongs to an earlier attempt) | | | | |
| T8 | CE at 20, WA at 25, AC at 31 | implement 10, debug 11, `ce = 1`, `nonOk = 1` | | | | |
| T9 | Reconcile: think + implement + debug + wrongLogic differ from active time by more than 60 s | flag `reconcile_gap` | | | | |
