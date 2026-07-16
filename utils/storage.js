const DEFAULT_SETTINGS = {
  cfHandle: "",
  editorialUnlockMode: "scaled", // "timed"|"manual"|"scaled"
  editorialUnlockMinutes: 30,
  hideRating: false,
  hideTags: true,
  revisitIntervalDays: [3, 7, 14],
  apiPollIntervalSeconds: 30,
  contestModeDefaultDuration: 120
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

  async initializeDefaults() {
    const data = await this.get([
      "settings", "sessions", "revisit_queue", "schema_version",
      "cf_solved_cache", "matched_problem_ids", "active_contest", "contests", "upsolve_debt"
    ]);
    const updates = {};
    if (!data.settings) updates.settings = DEFAULT_SETTINGS;
    if (!data.sessions) updates.sessions = [];
    if (!data.revisit_queue) updates.revisit_queue = [];
    if (!data.schema_version) updates.schema_version = 1;
    if (data.cf_solved_cache === undefined) updates.cf_solved_cache = null;
    if (data.matched_problem_ids === undefined) updates.matched_problem_ids = [];
    if (data.active_contest === undefined) updates.active_contest = null;
    if (data.contests === undefined) updates.contests = [];
    if (data.upsolve_debt === undefined) updates.upsolve_debt = [];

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
