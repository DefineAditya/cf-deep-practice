# Spec 01: Cold-Zone Metric (absolute progress)

## 1. Goal

Answer one question with one number: **"How many problems at my next level can I solve cold, in contest-like time?"**

SQI measures consistency against your own past. This metric measures capability against a fixed standard, so it can go up or down independently of how comfortable practice feels.

---

## 2. Definitions

| Term | Definition |
|------|------------|
| `R_ref` | Your current Codeforces rating at session start. Source: API `user.info`, cached up to 24 h. Fallback: manual setting. Stored on the session; never recomputed. |
| Band | `[R_ref + 100, R_ref + 200]`, inclusive. Both offsets configurable. |
| Unseen at start | Problem id is not in `cf_solved_cache.solvedIds`, has no earlier session record (any mode, any status), and is not in `revisit_queue`. **Evaluated and stored at session start**, because the solved cache will contain the problem after AC. |
| Cold solve | All true: mode is `practice` or `contest`; verdict AC; no tag hint; editorial never opened; unseen at start; problem rating known and inside the band. |
| Fast | Active time <= 45 min (Phase 1 + Phase 2, pauses excluded). Configurable. |
| **Cold-zone solve (CZ)** | **Cold and fast.** This is what the weekly count measures. |

### Dashboard buckets (every AC or abandoned session falls in exactly one)

| Bucket | Rule |
|--------|------|
| CZ | cold and fast |
| Cold, slow | cold and not fast |
| Aided in band | AC, rating in band, but hint, editorial, or seen before |
| Below band | AC, rating < `R_ref + 100` |
| Above band | AC, unaided, rating > `R_ref + 200` |
| Not solved | `gave_up` or `abandoned` |

### Weekly target

Default **4 CZ per week** (about 3 hours of 45-minute solves). Configurable. Week = Monday to Sunday in local time, plus a rolling-7-day figure for the popup.

---

## 3. Per-tag mastery levels

Tags are blinded during a session but known after it. Store `tags` on the session at its end, from `cf_problemset_cache`.

| Level | Rule |
|-------|------|
| L0 | No session with this tag |
| L1 | At least 1 session, any mode (including Learning) |
| L2 | At least 1 AC in practice or contest mode that is not cold-zone |
| L3 | At least **3 cold solves** with the tag, **2 of them fast**, and `ideaNote` filled on at least 2 of those |
| L4 | L3, plus a cold re-solve (from the Revisit flow, spec 04) of any problem with the tag, 14 or more days after the third cold solve |

`ideaNote`: after an AC in practice or contest mode, the HUD asks "One sentence: what was the key idea?" (optional, minimum 10 characters when filled). It is a cheap teach-back proxy.

---

## 4. Data model changes

### `SessionRecord` (new fields, all nullable)

```ts
refRatingAtStart: number | null;
problemRating: number | null;
unseenAtStart: boolean | null;
hintUsed: boolean;             // derived from existing S_indep inputs
editorialOpened: boolean;      // derived from existing S_indep inputs
activeMs: number | null;       // Phase1 + Phase2, pauses excluded
tags: string[] | null;         // filled at session end
ideaNote: string | null;
isRevisit: boolean;            // set by spec 04
```

### `settings` (new fields)

```ts
coldBandLow: number;        // default 100
coldBandHigh: number;       // default 200
coldTimeCapMin: number;     // default 45
coldWeeklyTarget: number;   // default 4
refRatingMode: "cf" | "manual";  // default "cf"
manualRefRating: number | null;
```

---

## 5. Algorithm

```js
// utils/cold.js  (pure functions, no chrome.* calls)

export function inBand(problemRating, refRating, cfg) {
  if (problemRating == null || refRating == null) return false;
  return problemRating >= refRating + cfg.coldBandLow &&
         problemRating <= refRating + cfg.coldBandHigh;
}

export function isCold(s, cfg) {
  return (s.mode === "practice" || s.mode === "contest") &&
         s.status === "AC" &&
         s.hintUsed === false &&
         s.editorialOpened === false &&
         s.unseenAtStart === true &&
         inBand(s.problemRating, s.refRatingAtStart, cfg);
}

export function isFast(s, cfg) {
  return s.activeMs != null && s.activeMs <= cfg.coldTimeCapMin * 60000;
}

export function isColdZone(s, cfg) { return isCold(s, cfg) && isFast(s, cfg); }

export function bucket(s, cfg) {
  if (s.status === "gave_up" || s.status === "abandoned") return "not_solved";
  if (isColdZone(s, cfg)) return "cz";
  if (isCold(s, cfg)) return "cold_slow";
  const unaided = s.hintUsed === false && s.editorialOpened === false;
  if (inBand(s.problemRating, s.refRatingAtStart, cfg)) return "aided_in_band";
  if (s.problemRating != null && s.refRatingAtStart != null) {
    if (s.problemRating < s.refRatingAtStart + cfg.coldBandLow) return "below_band";
    if (unaided) return "above_band";
  }
  return "aided_in_band";
}

export function weeklyCZ(sessions, cfg, weekStartMs) {
  const end = weekStartMs + 7 * 24 * 3600 * 1000;
  return sessions.filter(s => s.endedAt >= weekStartMs && s.endedAt < end &&
                              isColdZone(s, cfg)).length;
}

export function tagLevel(sessionsForTag, cfg, hasColdRevisitAfter14d) {
  if (sessionsForTag.length === 0) return 0;
  const cold = sessionsForTag.filter(s => isCold(s, cfg));
  const fast = cold.filter(s => isFast(s, cfg));
  const noted = cold.filter(s => (s.ideaNote || "").length >= 10);
  if (cold.length >= 3 && fast.length >= 2 && noted.length >= 2)
    return hasColdRevisitAfter14d ? 4 : 3;
  if (sessionsForTag.some(s => s.status === "AC" &&
      (s.mode === "practice" || s.mode === "contest"))) return 2;
  return 1;
}
```

---

## 6. UI

### Dashboard: "Cold Zone" card (top row)

- Large number: `CZ this week: 3 / 4`.
- Bar chart: last 8 weeks, target line at `coldWeeklyTarget`.
- Small breakdown: counts per bucket for the current week.

### Dashboard: tag table

| Tag | Level | Cold | Fast | Notes | Last cold |
|-----|-------|------|------|-------|-----------|

Sorted by level ascending, so the weakest tags are first. Do not show tags during an active session.

### Popup (one line)

`CZ 3/4 this week`

### HUD end-of-session summary

`Cold-zone: YES` or `NO: tag hint used` / `NO: 52 min (> 45)` / `NO: rating 1650 below band [1668, 1768]` / `NO: seen before`.

---

## 7. Edge cases

- Problem has no rating (some recent problems): not eligible, show "unrated" in the summary.
- `R_ref` changes after the session: use the stored `refRatingAtStart`.
- API unavailable at session start: use `manualRefRating` if set, otherwise `refRatingAtStart = null` and the session cannot be cold-zone (say why).
- A revisit session (`isRevisit`) is never "unseen", so it never counts as CZ. It only counts toward L4.
- Contest-mode sessions: rating is known from the problemset cache even if hidden on screen.
- Session spans a week boundary: use `endedAt`.
- Paused time is excluded from `activeMs`.

---

## 8. Acceptance tests

Assume `R_ref = 1568`, so the band is **[1668, 1768]**, cap 45 min.

| # | Case | Expected |
|---|------|----------|
| T1 | Rating 1700, AC, no hints, unseen, 40 min, practice | `cz` |
| T2 | Same as T1 but tag hint used | `aided_in_band` |
| T3 | Same as T1 but 50 min | `cold_slow` |
| T4 | Rating 1667, otherwise like T1 | `below_band` |
| T5 | Rating 1668 | `cz` |
| T6 | Rating 1768 | `cz` |
| T7 | Rating 1769, unaided | `above_band` |
| T8 | Learning mode, otherwise like T1 | not counted |
| T9 | Problem abandoned in an earlier session, now AC | `unseenAtStart = false`, so `aided_in_band` |
| T10 | `R_ref` changes to 1600 after the session | unchanged, uses 1568 |
| T11 | Problem rating `null` | not eligible |
| T12 | 3 cold (2 fast, 2 notes) for tag "dp" | level 3 |
| T13 | T12 plus a cold revisit 14+ days after the third solve | level 4 |
| T14 | Tag with only a Learning-mode session | level 1 |
