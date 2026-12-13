(function(root, factory) {
  if (typeof exports === 'object' && typeof module !== 'undefined') {
    module.exports = factory();
  } else {
    const mod = factory();
    if (typeof self !== 'undefined') self.Timing = mod;
    if (typeof window !== 'undefined') window.Timing = mod;
    if (root) root.Timing = mod;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';

  function overlapMs(aStart, aEnd, pauses) {
    if (!pauses || !Array.isArray(pauses) || pauses.length === 0) return 0;
    let total = 0;
    for (const p of pauses) {
      if (!p) continue;
      const ps = Array.isArray(p) ? p[0] : (p.start || p.startedAt || 0);
      const pe = Array.isArray(p) ? p[1] : (p.end || p.endedAt || ps);
      const s = Math.max(aStart, ps);
      const e = Math.min(aEnd, pe);
      if (e > s) total += e - s;
    }
    return total;
  }

  function span(start, end, pauses) {
    if (end <= start) return 0;
    return Math.max(0, (end - start) - overlapMs(start, end, pauses));
  }

  const NON_OK = new Set([
    "WRONG_ANSWER",
    "TIME_LIMIT_EXCEEDED",
    "MEMORY_LIMIT_EXCEEDED",
    "RUNTIME_ERROR",
    "IDLENESS_LIMIT_EXCEEDED"
  ]);

  function splitAttempt(a, subs, pauses, attemptEnd) {
    // a: { p1Start, p2Start, phase1Correct }
    // subs: [{ t (ms), verdict }] sorted by t
    const flags = [];
    pauses = pauses || [];
    const p1Start = a.p1Start != null ? a.p1Start : a.phase1StartedAt;
    let p2Start = a.p2Start != null ? a.p2Start : a.phase2StartedAt;
    if (p2Start == null) {
      p2Start = a.phase1EndedAt != null ? a.phase1EndedAt : attemptEnd;
    }

    const think = span(p1Start, p2Start, pauses);

    // Candidates: submissions at or after p2Start - 60s, up to attemptEnd
    const cand = (subs || []).filter(s => s && s.t >= (p2Start - 60000) && s.t <= attemptEnd);

    if (cand.length === 0) {
      const open = span(p2Start, attemptEnd, pauses);
      const isWrong = a.phase1Correct === false;
      return {
        think,
        implement: isWrong ? 0 : open,
        debug: 0,
        wrongLogic: isWrong ? open : 0,
        nonOk: 0,
        ce: 0,
        flags,
        firstSubmitAt: null,
        acAt: null
      };
    }

    const first = cand[0];
    if (first.t < p2Start) {
      flags.push("clock_skew");
    }
    const firstT = Math.max(first.t, p2Start);
    const ac = cand.find(s => s.verdict === "OK");
    const end = ac ? ac.t : attemptEnd;

    let implement = span(p2Start, firstT, pauses);
    let debug = (first.verdict === "OK") ? 0 : span(firstT, end, pauses);
    let wrongLogic = 0;

    if (a.phase1Correct === false) {
      wrongLogic = implement + debug;
      implement = 0;
      debug = 0;
    }

    const upToEnd = cand.filter(s => s.t <= end);
    return {
      think,
      implement,
      debug,
      wrongLogic,
      nonOk: upToEnd.filter(s => NON_OK.has(s.verdict)).length,
      ce: upToEnd.filter(s => s.verdict === "COMPILATION_ERROR").length,
      flags,
      firstSubmitAt: first.t,
      acAt: ac ? ac.t : null
    };
  }

  function reconcile(sessionActiveMs, parts) {
    const sum = parts.think + parts.implement + parts.debug + parts.wrongLogic;
    return Math.abs(sum - sessionActiveMs) <= 60000;
  }

  function splitSession(session, rawSubs) {
    const attempts = session.attempts || [];
    const pauses = session.pausedIntervals || [];
    const sessionEnd = session.endedAt || Date.now();

    // Normalize subs
    const normSubs = (rawSubs || []).map(s => {
      let t = s.t;
      if (t == null) {
        if (s.time != null) t = s.time;
        else if (s.creationTimeSeconds != null) t = s.creationTimeSeconds * 1000;
      }
      return {
        t,
        verdict: s.verdict || "TESTING",
        submissionId: s.submissionId || s.id
      };
    }).filter(s => s.t != null).sort((a, b) => a.t - b.t);

    let totalThink = 0;
    let totalImplement = 0;
    let totalDebug = 0;
    let totalWrongLogic = 0;
    let totalNonOk = 0;
    let totalCe = 0;
    const allFlags = new Set();
    let firstSubmitAt = null;
    let acAt = null;

    if (attempts.length === 0) {
      // Fallback single attempt
      const p1Start = session.startedAt || 0;
      const res = splitAttempt({ p1Start, p2Start: p1Start, phase1Correct: session.status === "ac" }, normSubs, pauses, sessionEnd);
      totalThink = res.think;
      totalImplement = res.implement;
      totalDebug = res.debug;
      totalWrongLogic = res.wrongLogic;
      totalNonOk = res.nonOk;
      totalCe = res.ce;
      res.flags.forEach(f => allFlags.add(f));
      firstSubmitAt = res.firstSubmitAt;
      acAt = res.acAt;
    } else {
      for (let i = 0; i < attempts.length; i++) {
        const a = attempts[i];
        let attemptEnd;
        if (i < attempts.length - 1) {
          attemptEnd = attempts[i + 1].phase1StartedAt || sessionEnd;
        } else {
          // Last attempt
          const acSub = normSubs.find(s => s.verdict === "OK" && s.t >= ((a.phase2StartedAt || a.phase1StartedAt || 0) - 60000));
          attemptEnd = acSub ? acSub.t : sessionEnd;
        }

        const res = splitAttempt(a, normSubs, pauses, attemptEnd);
        totalThink += res.think;
        totalImplement += res.implement;
        totalDebug += res.debug;
        totalWrongLogic += res.wrongLogic;
        totalNonOk += res.nonOk;
        totalCe += res.ce;
        res.flags.forEach(f => allFlags.add(f));

        if (firstSubmitAt === null && res.firstSubmitAt !== null) {
          firstSubmitAt = res.firstSubmitAt;
        }
        if (res.acAt !== null) {
          acAt = res.acAt;
        }
      }
    }

    const sessionActiveMs = session.activeMs != null
      ? session.activeMs
      : span(session.startedAt, sessionEnd, pauses);

    const parts = {
      think: totalThink,
      implement: totalImplement,
      debug: totalDebug,
      wrongLogic: totalWrongLogic
    };

    if (!reconcile(sessionActiveMs, parts)) {
      allFlags.add("reconcile_gap");
    }

    const implDebugTotal = totalImplement + totalDebug;
    const debugShare = implDebugTotal > 0 ? (totalDebug / implDebugTotal) : null;

    return {
      thinkMs: totalThink,
      implementMs: totalImplement,
      debugMs: totalDebug,
      wrongLogicMs: totalWrongLogic,
      nonOkCount: totalNonOk,
      ceCount: totalCe,
      firstSubmitAt,
      acAt,
      timingFlags: Array.from(allFlags),
      debugShare
    };
  }

  function median(arr) {
    if (!arr || !Array.isArray(arr) || arr.length === 0) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 !== 0) {
      return sorted[mid];
    }
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  return {
    overlapMs,
    span,
    splitAttempt,
    reconcile,
    splitSession,
    median,
    NON_OK
  };
});
