# CF Deep Practice: Improvement Specs

Status: draft v0.1. Scope: four additions. No change to the existing SQI or Elo formulas.

> **Read this first.** These specs were written from the public README (architecture, storage schema, file list), not from the source code. File and function names follow the README and may differ in your code. Check every Codeforces API field against the official API documentation before coding.

---

## 1. Why these four

SQI's speed score divides your solve time by the median of your own past clean solves in the same rating band. A clean, unaided, first-try solve at exactly your usual pace scores:

```
S_speed = 0.67   (r = 1.0)
S_indep = S_logic = S_impl = 1.0
SQI = (0.55 x 0.67 + 0.15 + 0.15 + 0.15) x 100 = 81.9   -> grade A
```

So "my normal pace" is an A by construction. SQI measures consistency against yourself. It cannot say whether that pace is fast enough for a contest. Observed result: the 7-session SQI average sat at 60-90 while contest performance stayed around 1500-1580.

Four gaps follow from this:

| # | Gap | Consequence |
|---|-----|-------------|
| 1 | No absolute measure of capability | Cannot tell progress from comfort |
| 2 | Debugging is lumped into "implementation" (Phase 2) | The split that matters most is hidden |
| 3 | Contest times and practice times are never compared | A 2x contest slowdown is invisible |
| 4 | Spaced repetition is scheduled but not visible | Revisits get skipped |

---

## 2. The specs

| ID | File | Adds | Touches (README names) | Effort | Depends on |
|----|------|------|------------------------|--------|------------|
| 01 | `01-cold-zone-metric.md` | Weekly count of cold, fast solves in the next-level band, plus per-tag mastery levels | `utils/sqi.js` (or new `utils/cold.js`), `utils/storage.js`, `content/problem-page.js`, `dashboard/`, `popup/` | 3-4 h | none |
| 02 | `02-auto-debug-time.md` | Think / Implement / Debug split derived from verdict timestamps | `background/service-worker.js`, `content/problem-page.js`, `dashboard/` | 3 h | none |
| 03 | `03-contest-ledger.md` | Real contest times per problem, compared with practice times | `utils/cf-api.js`, new `utils/ledger.js`, `dashboard/` | 5-6 h | 01 (for practice medians) |
| 04 | `04-revisit-badge.md` | Visible due/overdue revisit count, toolbar badge, one-click cold re-solve | `background/service-worker.js`, `popup/` | 2 h | none |

**Build order: 02 -> 01 -> 04 -> 03.** Spec 02 has no dependencies and gives data the others use. Spec 03 is the largest and needs 01.

Total: about 13-15 hours. At a cap of 3 hours per week, that is 4-5 weeks. Do not start before the Ascent semifinal (6 Dec).

---

## 3. Rules that apply to every spec

1. **Schema versioning.** Bump `schema_version`. Add a migration that backfills every new field with `null`. Never recompute or rewrite old SQI or Elo values.
2. **No formula changes.** SQI, Elo and rank tiers stay as documented. New metrics sit beside them.
3. **Pure functions.** Put calculation logic in pure functions (no `chrome.*` calls) so it can be tested with plain Node scripts.
4. **Tests.** Every spec ends with an acceptance-test table. Turn each row into a test in `tests/`. A spec is done when all its rows pass.
5. **Permissions.** Add nothing to `manifest.json` beyond what already exists. If a spec seems to need a new permission, stop and rethink.
6. **Local data only.** Nothing leaves the browser.

---

## 4. How to know it worked (check after 4 weeks)

- The weekly cold-zone count exists for every week and the target line is visible.
- Median debug share is known per rating tier.
- The contest ledger shows at least 3 contests with a practice-vs-contest ratio.
- Overdue revisits older than 3 days: zero, or a written reason.

If none of these changed a decision you made, the tool needs less, not more.

---

## 5. Guardrails: what NOT to build before all four are done

- New gamification (ranks, streaks, badges beyond spec 04).
- Changes to the SQI weights or the Elo K-factors.
- New problem sources or matchmaking rules.

---

## 6. README fixes (30 minutes)

- [ ] Replace `your-username` in the clone URL with the real one.
- [ ] Add the `LICENSE` file the badge points to, or remove the badge.
- [ ] Add `cf-deep-practice-backup.json` to `.gitignore` and remove it from the repo history (`git rm --cached` is not enough for a public repo: rewrite history or recreate the repo).
- [ ] Add a "Limitations" section: SQI is relative to your own median; it is not a contest predictor.
- [ ] Add screenshots of the HUD, the dashboard and the matchmaking lobby.
- [ ] Link `docs/IMPROVEMENTS.md` from the README.
