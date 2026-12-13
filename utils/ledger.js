(function(root, factory) {
  if (typeof exports === 'object' && typeof module !== 'undefined') {
    module.exports = factory();
  } else {
    const mod = factory();
    if (typeof self !== 'undefined') self.Ledger = mod;
    if (typeof window !== 'undefined') window.Ledger = mod;
    if (root) root.Ledger = mod;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';

  function median(arr) {
    if (!arr || arr.length === 0) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 !== 0) {
      return sorted[mid];
    }
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function computeContestProblemTimes(solvedItems, durationSeconds) {
    // solvedItems: [{ index, rating, relativeTimeSeconds, nonOkBefore }]
    const durationMin = Math.round((durationSeconds || 0) / 60);
    if (!solvedItems || solvedItems.length === 0) {
      return {
        solved: [],
        unusedMin: durationMin
      };
    }

    // T4: Sort by relativeTimeSeconds ascending first
    const sorted = [...solvedItems].sort((a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds);

    const solved = [];
    let prevSolvedAtMin = 0;

    for (let i = 0; i < sorted.length; i++) {
      const item = sorted[i];
      const solvedAtMin = Math.round(item.relativeTimeSeconds / 60);
      const incrementalMin = i === 0 ? solvedAtMin : Math.max(0, solvedAtMin - prevSolvedAtMin);
      prevSolvedAtMin = solvedAtMin;

      solved.push({
        index: item.index,
        rating: item.rating != null ? item.rating : null,
        solvedAtMin,
        incrementalMin,
        nonOkBefore: item.nonOkBefore || 0,
        sessionId: item.sessionId || null
      });
    }

    const lastSolvedAtMin = solved.length > 0 ? solved[solved.length - 1].solvedAtMin : 0;
    const unusedMin = Math.max(0, durationMin - lastSolvedAtMin);

    return {
      solved,
      unusedMin
    };
  }

  function parseContestSubmissions(contestSubmissions, contestInfo, ratingRow, problemsetMap) {
    // Keep only CONTESTANT submissions (T5)
    const contestantSubs = (contestSubmissions || []).filter(s =>
      s.author && s.author.participantType === "CONTESTANT"
    );

    const NON_OK_VERDICTS = new Set([
      "WRONG_ANSWER", "TIME_LIMIT_EXCEEDED", "MEMORY_LIMIT_EXCEEDED",
      "RUNTIME_ERROR", "IDLENESS_LIMIT_EXCEEDED", "COMPILATION_ERROR"
    ]);

    // Group by problem index
    const byProblem = {};
    for (const sub of contestantSubs) {
      const idx = sub.problem ? sub.problem.index : "unknown";
      if (!byProblem[idx]) {
        byProblem[idx] = [];
      }
      byProblem[idx].push(sub);
    }

    const solvedRaw = [];
    const attemptedUnsolved = [];

    for (const [idx, subs] of Object.entries(byProblem)) {
      subs.sort((a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds);
      const okSub = subs.find(s => s.verdict === "OK");

      let rating = null;
      if (subs[0] && subs[0].problem && subs[0].problem.rating != null) {
        rating = subs[0].problem.rating;
      } else if (problemsetMap && contestInfo) {
        const key = String(contestInfo.id) + idx;
        if (problemsetMap[key] && problemsetMap[key].rating != null) {
          rating = problemsetMap[key].rating;
        }
      }

      if (okSub) {
        const nonOkBefore = subs.filter(s =>
          s.relativeTimeSeconds < okSub.relativeTimeSeconds &&
          NON_OK_VERDICTS.has(s.verdict)
        ).length;

        solvedRaw.push({
          index: idx,
          rating,
          relativeTimeSeconds: okSub.relativeTimeSeconds,
          nonOkBefore
        });
      } else {
        const nonOk = subs.filter(s => NON_OK_VERDICTS.has(s.verdict)).length;
        if (nonOk > 0) {
          attemptedUnsolved.push({ index: idx, nonOk });
        }
      }
    }

    const durationSeconds = contestInfo ? contestInfo.durationSeconds : (ratingRow ? 7200 : 7200);
    const { solved, unusedMin } = computeContestProblemTimes(solvedRaw, durationSeconds);

    const rated = Boolean(ratingRow && ratingRow.rank != null);

    return {
      contestId: contestInfo ? contestInfo.id : (ratingRow ? ratingRow.contestId : 0),
      name: contestInfo ? contestInfo.name : (ratingRow ? ratingRow.contestName : "Contest"),
      startTimeSeconds: contestInfo ? contestInfo.startTimeSeconds : 0,
      durationSeconds,
      rated,
      rank: ratingRow ? ratingRow.rank : null,
      oldRating: ratingRow ? ratingRow.oldRating : null,
      newRating: ratingRow ? ratingRow.newRating : null,
      solved,
      attemptedUnsolved,
      unusedMin
    };
  }

  function computeContestVsPracticeRatios(ledgerContests, practiceSessions) {
    // ledgerContests: array of contest records from contest_ledger
    // practiceSessions: array of session records
    // Rating buckets: round(problemRating / 100) * 100
    const contestBuckets = {};
    const practiceBuckets = {};

    for (const c of (ledgerContests || [])) {
      for (const p of (c.solved || [])) {
        if (p.rating == null) continue;
        const b = Math.round(p.rating / 100) * 100;
        if (!contestBuckets[b]) contestBuckets[b] = [];
        contestBuckets[b].push(p.incrementalMin);
      }
    }

    for (const s of (practiceSessions || [])) {
      // Must be clean/cold solve (cold-zone or cold-slow, spec 01)
      if (s.problemRating == null) continue;
      const status = (s.status || "").toLowerCase();
      if (status !== "ac") continue;
      if (s.hintUsed === true || s.editorialOpened === true) continue;
      const timeMin = (s.activeMs || (s.endedAt - s.startedAt)) / 60000;
      if (timeMin <= 0) continue;

      const b = Math.round(s.problemRating / 100) * 100;
      if (!practiceBuckets[b]) practiceBuckets[b] = [];
      practiceBuckets[b].push(timeMin);
    }

    const allBuckets = new Set([
      ...Object.keys(contestBuckets),
      ...Object.keys(practiceBuckets)
    ]);

    const result = [];
    for (const bStr of Array.from(allBuckets).sort((x, y) => Number(x) - Number(y))) {
      const b = Number(bStr);
      const cTimes = contestBuckets[b] || [];
      const pTimes = practiceBuckets[b] || [];

      const cCount = cTimes.length;
      const pCount = pTimes.length;

      let contestMed = null;
      let practiceMed = null;
      let ratio = null;
      let flagged = false;

      if (cCount >= 3 && pCount >= 3) {
        contestMed = Math.round(median(cTimes) * 10) / 10;
        practiceMed = Math.round(median(pTimes) * 10) / 10;
        if (practiceMed > 0) {
          ratio = Math.round((contestMed / practiceMed) * 100) / 100;
          flagged = ratio >= 1.5;
        }
      } else {
        if (cCount > 0) contestMed = Math.round(median(cTimes) * 10) / 10;
        if (pCount > 0) practiceMed = Math.round(median(pTimes) * 10) / 10;
      }

      result.push({
        bucket: b,
        contestCount: cCount,
        practiceCount: pCount,
        contestMed,
        practiceMed,
        ratio,
        flagged
      });
    }

    return result;
  }

  return {
    median,
    computeContestProblemTimes,
    parseContestSubmissions,
    computeContestVsPracticeRatios
  };
});
