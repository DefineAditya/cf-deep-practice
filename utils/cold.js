(function(root, factory) {
  if (typeof exports === 'object' && typeof module !== 'undefined') {
    module.exports = factory();
  } else {
    const mod = factory();
    if (typeof self !== 'undefined') self.Cold = mod;
    if (typeof window !== 'undefined') window.Cold = mod;
    if (root) root.Cold = mod;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';

  const DEFAULT_CONFIG = {
    coldBandLow: 100,
    coldBandHigh: 200,
    coldTimeCapMin: 45,
    coldWeeklyTarget: 4,
    refRatingMode: "cf",
    manualRefRating: null
  };

  function mergeConfig(cfg) {
    return Object.assign({}, DEFAULT_CONFIG, cfg || {});
  }

  function inBand(problemRating, refRating, cfg) {
    if (problemRating == null || refRating == null) return false;
    const c = mergeConfig(cfg);
    const baseRef = Math.round(refRating / 100) * 100;
    return problemRating >= (baseRef + c.coldBandLow) &&
           problemRating <= (baseRef + c.coldBandHigh);
  }

  function isCold(s, cfg) {
    if (!s) return false;
    const mode = s.mode;
    if (mode !== "practice" && mode !== "contest") return false;
    const status = (s.status || "").toLowerCase();
    if (status !== "ac") return false;
    if (s.hintUsed === true) return false;
    if (s.editorialOpened === true) return false;
    if (s.unseenAtStart !== true) return false;
    if (s.isRevisit === true) return false; // Revisit is not cold-zone
    return inBand(s.problemRating, s.refRatingAtStart, cfg);
  }

  function isFast(s, cfg) {
    if (!s || s.activeMs == null) return false;
    const c = mergeConfig(cfg);
    return s.activeMs <= c.coldTimeCapMin * 60000;
  }

  function isColdZone(s, cfg) {
    return isCold(s, cfg) && isFast(s, cfg);
  }

  function bucket(s, cfg) {
    if (!s) return "not_solved";
    const status = (s.status || "").toLowerCase();
    if (status === "gave_up" || status === "abandoned") return "not_solved";
    if (status !== "ac") return "not_solved";
    if (s.mode === "learning") return "not_counted";

    const c = mergeConfig(cfg);
    if (isColdZone(s, c)) return "cz";
    if (isCold(s, c)) return "cold_slow";

    const unaided = (s.hintUsed !== true && s.editorialOpened !== true);

    if (inBand(s.problemRating, s.refRatingAtStart, c)) {
      return "aided_in_band";
    }

    if (s.problemRating != null && s.refRatingAtStart != null) {
      const baseRef = Math.round(s.refRatingAtStart / 100) * 100;
      if (s.problemRating < (baseRef + c.coldBandLow)) {
        return "below_band";
      }
      if (unaided && s.problemRating > (baseRef + c.coldBandHigh)) {
        return "above_band";
      }
    }

    return "aided_in_band";
  }

  function getWeekStartMs(timestamp) {
    const d = new Date(timestamp);
    const day = d.getDay(); // 0 is Sunday, 1 is Monday...
    const diff = d.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
    const monday = new Date(d.setDate(diff));
    monday.setHours(0, 0, 0, 0);
    return monday.getTime();
  }

  function weeklyCZ(sessions, cfg, weekStartMs) {
    const c = mergeConfig(cfg);
    const end = weekStartMs + 7 * 24 * 3600 * 1000;
    return (sessions || []).filter(s =>
      s && s.endedAt != null &&
      s.endedAt >= weekStartMs && s.endedAt < end &&
      isColdZone(s, c)
    ).length;
  }

  function rolling7DayCZ(sessions, cfg, nowMs) {
    nowMs = nowMs || Date.now();
    const c = mergeConfig(cfg);
    const start = nowMs - 7 * 24 * 3600 * 1000;
    return (sessions || []).filter(s =>
      s && s.endedAt != null &&
      s.endedAt >= start && s.endedAt <= nowMs &&
      isColdZone(s, c)
    ).length;
  }

  function tagLevel(sessionsForTag, cfg, hasColdRevisitAfter14d) {
    if (!sessionsForTag || sessionsForTag.length === 0) return 0;
    const c = mergeConfig(cfg);

    const cold = sessionsForTag.filter(s => isCold(s, c));
    const fast = cold.filter(s => isFast(s, c));
    const noted = cold.filter(s => (s.ideaNote || "").trim().length >= 10);

    if (cold.length >= 3 && fast.length >= 2 && noted.length >= 2) {
      return hasColdRevisitAfter14d ? 4 : 3;
    }
    if (sessionsForTag.some(s => (s.status || "").toLowerCase() === "ac" && (s.mode === "practice" || s.mode === "contest"))) {
      return 2;
    }
    return 1;
  }

  return {
    DEFAULT_CONFIG,
    mergeConfig,
    inBand,
    isCold,
    isFast,
    isColdZone,
    bucket,
    getWeekStartMs,
    weeklyCZ,
    rolling7DayCZ,
    tagLevel
  };
});
