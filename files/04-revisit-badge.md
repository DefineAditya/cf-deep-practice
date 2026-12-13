# Spec 04: Revisit Badge and One-Click Cold Re-Solve

## 1. Goal

The spaced-repetition queue already exists (3, 7, 14 days) but nothing tells you it is overdue. Make it **visible** and make acting on it **one click**.

A revisit only helps if it is a cold re-solve. Reading your old solution does not count.

---

## 2. Definitions

| Term | Definition |
|------|------------|
| Due | `dueAt <= now` |
| Late days | `floor((now - dueAt) / 24 h)`, minimum 0 |
| Status | `upcoming` (dueAt in the future), `due` (late days = 0), `late` (1-3 days), `overdue` (more than 3 days) |
| Revisit session | A practice-mode session started from the queue, tags blinded, flagged `isRevisit = true` |

### Item fields (add what is missing from `RevisitItem`)

```ts
problemId: string;       // e.g. "1950A"
stepIndex: number;       // 0, 1, 2 for +3, +7, +14 days
dueAt: number;           // ms epoch
lastSolvedAt: number;    // ms epoch
lastSQI: number | null;
reason: string;          // why enrolled: "editorial", "2+ attempts", "gave_up", "learning"
```

Promotion and reset rules stay as in the README (clean re-solve with SQI >= 70 advances; below 70 or Learning mode resets to day 3; finishing the 14-day step removes the item).

---

## 3. Behaviour

### Toolbar badge

- Text: the number of items with status `due`, `late` or `overdue` (cap at "9+").
- Colour: amber if the worst status is `due`; orange if `late`; red if any item is `overdue`.
- Updated on: the `revisit_check` alarm, any change to `revisit_queue` (`chrome.storage.onChanged`), and browser start.

```js
async function updateBadge() {
  const { revisit_queue = [] } = await chrome.storage.local.get("revisit_queue");
  const now = Date.now(), DAY = 86400000;
  const dueItems = revisit_queue.filter(i => i.dueAt <= now);
  const worst = Math.max(0, ...dueItems.map(i => Math.floor((now - i.dueAt) / DAY)));
  await chrome.action.setBadgeText({ text: dueItems.length ? String(Math.min(dueItems.length, 9)) + (dueItems.length > 9 ? "+" : "") : "" });
  await chrome.action.setBadgeBackgroundColor({ color: worst > 3 ? "#EF4444" : worst >= 1 ? "#FF8C00" : "#F59E0B" });
}
```

### Popup

Add a section at the top, above the active-session area:

```
REVISITS   3 due   (1 overdue)                       [Open list]
```

"Open list" shows a table:

| Problem | Step | Due | Late | Last SQI | Action |
|---------|------|-----|------|----------|--------|
| 1950A | +7d | today | 0 | 74 | [Cold re-solve] |

### "Cold re-solve" button

1. Opens the problem URL.
2. Creates a practice-mode session with `isRevisit = true`, tags and rating blinded, no tag hint, editorial gated as usual.
3. On AC with SQI >= 70, the existing promotion rule runs.
4. A revisit that was solved cold within the time cap counts toward level 4 in spec 01.

### Notification

At most **one** desktop notification per day, only when there is at least one `late` or `overdue` item. Text: `N revisits overdue. Oldest: <problemId>, <k> days late.` Do not notify for plain `due` items.

### Combined debt line (optional)

If `upsolve_debt` is non-empty, show it on the same line: `Debts: 2 upsolves, 3 revisits`. Keep the two lists separate in storage.

---

## 4. Edge cases

- Browser closed for days: on next start, the badge is rebuilt from `dueAt`; items are never auto-reset or deleted for being late.
- Item solved cold but SQI < 70: reset to the day-3 step, per the existing rule.
- Same problem enrolled twice: keep one item with the earliest `dueAt`.
- User deletes a session: remove its revisit item unless the problem was enrolled by another session.
- Clock change (travel, manual): compute from `Date.now()` each time; do not cache "days late".
- Problem no longer available (removed from the problemset): keep the item and show "unavailable"; allow manual removal.

---

## 5. Acceptance tests

Assume `now = Day 10, 12:00`.

| # | Case | Expected |
|---|------|----------|
| T1 | Item with `dueAt = Day 10, 18:00` | status `upcoming`, badge unchanged |
| T2 | Item with `dueAt = Day 10, 09:00` | `due`, badge "1", amber |
| T3 | Item with `dueAt = Day 8, 12:00` | late days 2, `late`, orange |
| T4 | Item with `dueAt = Day 5, 12:00` | late days 5, `overdue`, red |
| T5 | 12 due items | badge text "9+" |
| T6 | No due items | badge text empty |
| T7 | Daily notification | sent once; a second `revisit_check` the same day sends none |
| T8 | Cold re-solve clean (SQI 82) at step 1 | advances to step 2, `dueAt = now + 14 d` |
| T9 | Cold re-solve SQI 64 | resets to step 0 (`+3 d`) |
| T10 | Clean re-solve at the final (+14 d) step | item removed |
| T11 | `isRevisit` session AC | never counts as cold-zone (spec 01), counts toward L4 if cold and in time |
