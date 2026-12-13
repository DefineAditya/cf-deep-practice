(function(root, factory) {
  if (typeof exports === 'object' && typeof module !== 'undefined') {
    module.exports = factory();
  } else {
    const mod = factory();
    if (typeof self !== 'undefined') self.Revisit = mod;
    if (typeof window !== 'undefined') window.Revisit = mod;
    if (root) root.Revisit = mod;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';

  const DAY = 86400000;
  const DEFAULT_INTERVALS = [3, 7, 14];

  function getItemDueAt(item) {
    if (!item) return 0;
    if (item.dueAt != null) return item.dueAt;
    if (item.nextRevisitDate) {
      const ts = new Date(item.nextRevisitDate).getTime();
      if (!isNaN(ts)) return ts;
    }
    return 0;
  }

  function getItemStatus(item, now) {
    now = now || Date.now();
    const dueAt = getItemDueAt(item);
    if (dueAt > now) {
      return { status: "upcoming", lateDays: 0, dueAt };
    }
    const lateDays = Math.max(0, Math.floor((now - dueAt) / DAY));
    if (lateDays === 0) {
      return { status: "due", lateDays: 0, dueAt };
    } else if (lateDays >= 1 && lateDays <= 3) {
      return { status: "late", lateDays, dueAt };
    } else {
      return { status: "overdue", lateDays, dueAt };
    }
  }

  function computeBadgeState(queue, now) {
    now = now || Date.now();
    const items = queue || [];
    const dueItems = [];
    let worstLateDays = -1;

    for (const item of items) {
      const res = getItemStatus(item, now);
      if (res.status === "due" || res.status === "late" || res.status === "overdue") {
        dueItems.push({ item, res });
        if (res.lateDays > worstLateDays) {
          worstLateDays = res.lateDays;
        }
      }
    }

    if (dueItems.length === 0) {
      return { text: "", color: "" };
    }

    const text = dueItems.length > 9 ? "9+" : String(dueItems.length);
    let color = "#F59E0B"; // amber for due (lateDays === 0)
    if (worstLateDays > 3) {
      color = "#EF4444"; // red for overdue
    } else if (worstLateDays >= 1) {
      color = "#FF8C00"; // orange for late
    }

    return { text, color, count: dueItems.length, worstLateDays };
  }

  function shouldSendNotification(queue, lastNotificationDateIso, now) {
    now = now || Date.now();
    const todayIso = new Date(now).toISOString().split('T')[0];
    if (lastNotificationDateIso === todayIso) {
      return { shouldNotify: false, notification: null };
    }

    const items = queue || [];
    let lateOverdueItems = [];

    for (const item of items) {
      const res = getItemStatus(item, now);
      if (res.status === "late" || res.status === "overdue") {
        lateOverdueItems.push({ item, res });
      }
    }

    if (lateOverdueItems.length === 0) {
      return { shouldNotify: false, notification: null };
    }

    // Sort by lateDays descending to find the oldest
    lateOverdueItems.sort((a, b) => b.res.lateDays - a.res.lateDays);
    const oldest = lateOverdueItems[0];
    const n = lateOverdueItems.length;
    const oldestId = oldest.item.problemId || oldest.item.problemName || "problem";
    const k = oldest.res.lateDays;

    return {
      shouldNotify: true,
      todayIso,
      notification: {
        title: "CF Deep Practice — Overdue Revisits",
        message: `${n} revisit${n > 1 ? "s" : ""} overdue. Oldest: ${oldestId}, ${k} day${k > 1 ? "s" : ""} late.`
      }
    };
  }

  function processRevisitAC(queue, problemId, sqi, isLearning, intervals, now) {
    now = now || Date.now();
    intervals = (intervals && intervals.length > 0) ? intervals : DEFAULT_INTERVALS;
    const list = [...(queue || [])];
    const idx = list.findIndex(i => i.problemId === problemId);
    if (idx === -1) return list;

    const item = Object.assign({}, list[idx]);
    const step = item.stepIndex != null ? item.stepIndex : (item.intervalIndex || 0);

    if (!isLearning && sqi != null && sqi >= 70) {
      const nextStep = step + 1;
      if (nextStep < intervals.length) {
        item.stepIndex = nextStep;
        item.intervalIndex = nextStep;
        item.dueAt = now + intervals[nextStep] * DAY;
        item.nextRevisitDate = new Date(item.dueAt).toISOString().split('T')[0];
        item.lastSolvedAt = now;
        item.lastSQI = sqi;
        list[idx] = item;
      } else {
        // Final step completed (+14d), remove item
        list.splice(idx, 1);
      }
    } else {
      // Reset to step 0
      item.stepIndex = 0;
      item.intervalIndex = 0;
      item.dueAt = now + intervals[0] * DAY;
      item.nextRevisitDate = new Date(item.dueAt).toISOString().split('T')[0];
      item.lastSolvedAt = now;
      item.lastSQI = sqi;
      list[idx] = item;
    }

    return list;
  }

  return {
    DAY,
    DEFAULT_INTERVALS,
    getItemDueAt,
    getItemStatus,
    computeBadgeState,
    shouldSendNotification,
    processRevisitAC
  };
});
