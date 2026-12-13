const DEFAULT_SETTINGS = {
  cfHandle: "",
  editorialUnlockMode: "scaled", // "timed"|"manual"|"scaled"
  editorialUnlockMinutes: 30,
  hideRating: false,
  hideTags: true,
  revisitIntervalDays: [3, 7, 14],
  apiPollIntervalSeconds: 30,
  contestModeDefaultDuration: 120,
  coldBandLow: 100,
  coldBandHigh: 200,
  coldTimeCapMin: 45,
  coldWeeklyTarget: 4,
  refRatingMode: "cf", // "cf"|"manual"
  manualRefRating: null
};

const Storage = {
  async get(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.get(keys, resolve);
    });
  },

  async set(data) {
    return new Promise((resolve) => {
      chrome.storage.local.set(data, resolve);
    });
  },

  async getSettings() {
    const data = await this.get(["settings"]);
    return data.settings || DEFAULT_SETTINGS;
  },

  async saveSettings(settings) {
    await this.set({ settings });
  },

  async getActiveSession() {
    const data = await this.get(["active_session"]);
    return data.active_session || null;
  },

  async setActiveSession(session) {
    await this.set({ active_session: session });
  },

  async clearActiveSession() {
    return new Promise((resolve) => {
      chrome.storage.local.remove(["active_session"], resolve);
    });
  },

  async getSessions() {
    const data = await this.get(["sessions"]);
    return data.sessions || [];
  },

  async saveSession(session) {
    const sessions = await this.getSessions();
    const idx = sessions.findIndex(s => s.sessionId === session.sessionId);
    if (idx !== -1) {
      sessions[idx] = session;
    } else {
      sessions.push(session);
    }
    await this.set({ sessions });
  },

  async getRevisitQueue() {
    const data = await this.get(["revisit_queue"]);
    return data.revisit_queue || [];
  },

  async setRevisitQueue(queue) {
    await this.set({ revisit_queue: queue });
  },

  async getSessionById(sessionId) {
    const sessions = await this.getSessions();
    return sessions.find(s => s.sessionId === sessionId) || null;
  },

  async updateSessionInStorage(session) {
    await this.saveSession(session);
  },

  async getSolvedCache() {
    const data = await this.get(["cf_solved_cache"]);
    return data.cf_solved_cache || null;
  },

  async saveSolvedCache(cache) {
    await this.set({ cf_solved_cache: cache });
  },

  async getMatchedProblemIds() {
    const data = await this.get(["matched_problem_ids"]);
    return data.matched_problem_ids || [];
  },

  async appendMatchedProblemId(problemId) {
    const ids = await this.getMatchedProblemIds();
    if (!ids.includes(problemId)) {
      ids.push(problemId);
      await this.set({ matched_problem_ids: ids });
    }
  },

  async getActiveContest() {
    const data = await this.get(["active_contest"]);
    return data.active_contest || null;
  },

  async saveActiveContest(contest) {
    await this.set({ active_contest: contest });
  },

  async getAllContests() {
    const data = await this.get(["contests"]);
    return data.contests || [];
  },

  async appendContestToStorage(contest) {
    const contests = await this.getAllContests();
    contests.push(contest);
    await this.set({ contests });
  },

  async getUpsolveDebt() {
    const data = await this.get(["upsolve_debt"]);
    return data.upsolve_debt || [];
  },

  async setUpsolveDebt(debt) {
    await this.set({ upsolve_debt: debt });
  },

  async getContestLedger() {
    const data = await this.get(["contest_ledger"]);
    return data.contest_ledger || {};
  },

  async saveContestLedger(ledger) {
    await this.set({ contest_ledger: ledger });
  },

  async getLedgerLastSync() {
    const data = await this.get(["ledger_last_sync"]);
    return data.ledger_last_sync || null;
  },

  async setLedgerLastSync(time) {
    await this.set({ ledger_last_sync: time });
  },

  async initializeDefaults() {
    const data = await this.get([
      "settings", "sessions", "revisit_queue", "schema_version",
      "cf_solved_cache", "matched_problem_ids", "active_contest", "contests", "upsolve_debt",
      "contest_ledger", "ledger_last_sync", "last_revisit_notification_date"
    ]);
    const updates = {};
    if (!data.settings) {
      updates.settings = DEFAULT_SETTINGS;
    } else {
      // Merge any new default settings
      updates.settings = Object.assign({}, DEFAULT_SETTINGS, data.settings);
    }
    if (!data.sessions) updates.sessions = [];
    if (!data.revisit_queue) updates.revisit_queue = [];
    if (data.cf_solved_cache === undefined) updates.cf_solved_cache = null;
    if (data.matched_problem_ids === undefined) updates.matched_problem_ids = [];
    if (data.active_contest === undefined) updates.active_contest = null;
    if (data.contests === undefined) updates.contests = [];
    if (data.upsolve_debt === undefined) updates.upsolve_debt = [];
    if (data.contest_ledger === undefined) updates.contest_ledger = {};
    if (data.ledger_last_sync === undefined) updates.ledger_last_sync = null;

    // Schema version migration: upgrade to version 2
    const currentVersion = data.schema_version || 1;
    if (currentVersion < 2) {
      updates.schema_version = 2;
      // Backfill new fields on past sessions with null/defaults without touching SQI/Elo
      const sessions = data.sessions || [];
      let sessionsModified = false;
      for (const s of sessions) {
        if (s.implementMs === undefined) { s.implementMs = null; sessionsModified = true; }
        if (s.debugMs === undefined) { s.debugMs = null; sessionsModified = true; }
        if (s.wrongLogicMs === undefined) { s.wrongLogicMs = null; sessionsModified = true; }
        if (s.nonOkCount === undefined) { s.nonOkCount = null; sessionsModified = true; }
        if (s.ceCount === undefined) { s.ceCount = null; sessionsModified = true; }
        if (s.firstSubmitAt === undefined) { s.firstSubmitAt = null; sessionsModified = true; }
        if (s.acAt === undefined) { s.acAt = null; sessionsModified = true; }
        if (s.pausedIntervals === undefined) { s.pausedIntervals = []; sessionsModified = true; }
        if (s.timingFlags === undefined) { s.timingFlags = []; sessionsModified = true; }
        if (s.refRatingAtStart === undefined) { s.refRatingAtStart = null; sessionsModified = true; }
        if (s.unseenAtStart === undefined) { s.unseenAtStart = null; sessionsModified = true; }
        if (s.ideaNote === undefined) { s.ideaNote = null; sessionsModified = true; }
        if (s.isRevisit === undefined) { s.isRevisit = false; sessionsModified = true; }
      }
      if (sessionsModified) {
        updates.sessions = sessions;
      }
    } else {
      updates.schema_version = currentVersion;
    }

    if (Object.keys(updates).length > 0) {
      await this.set(updates);
    }
  },
  
  async abandonActiveSession() {
    const activeSession = await this.getActiveSession();
    if (activeSession && activeSession.status === "in_progress") {
      activeSession.status = "abandoned";
      activeSession.endedAt = Date.now();
      if (activeSession.attempts && activeSession.attempts.length > 0) {
        const lastAttempt = activeSession.attempts[activeSession.attempts.length - 1];
        lastAttempt.wasAbandoned = true;
      }
      
      const sessions = await this.getSessions();
      const sqiFunc = typeof window !== 'undefined' ? window.computeSQI : self.computeSQI;
      const eloObj = typeof window !== 'undefined' ? window.Elo : self.Elo;

      if (sqiFunc && eloObj) {
        const sqiResult = sqiFunc(activeSession, sessions);
        activeSession.sqi = sqiResult.sqi;
        activeSession.speedConfidence = sqiResult.speedConfidence;
        activeSession.sqiComponents = sqiResult.components;
        await eloObj.processSessionElo(activeSession, sessions);
      }

      await this.saveSession(activeSession);
      await this.clearActiveSession();
    }
  },

  async cancelActiveSession() {
    // Deletes the active session without penalty or history recording
    await this.clearActiveSession();
  }
};

if (typeof self !== 'undefined') { self.Storage = Storage; }
if (typeof window !== 'undefined') { window.Storage = Storage; }
