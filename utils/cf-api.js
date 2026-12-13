const CFApi = {
  baseUrl: 'https://codeforces.com/api/',

  async _fetch(endpoint, retries = 3, backoff = 2000) {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`);
      if (response.status === 429) {
        if (retries > 0) {
          const waitTime = Math.min(backoff * 2, 5 * 60 * 1000);
          await new Promise(r => setTimeout(r, waitTime));
          return this._fetch(endpoint, retries - 1, waitTime);
        }
      }
      if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
      }
      const data = await response.json();
      if (data.status !== "OK") {
        throw new Error(`API returned non-OK status: ${data.comment}`);
      }
      return data.result;
    } catch (error) {
      console.error(`[CF Deep Practice API] Error fetching ${endpoint}:`, error);
      return null;
    }
  },

  async getRecentSubmissions(handle, count = 10) {
    if (!handle) return null;
    return this._fetch(`user.status?handle=${encodeURIComponent(handle)}&count=${count}`);
  },

  async getUserInfo(handle) {
    if (!handle) return null;
    const res = await this._fetch(`user.info?handles=${encodeURIComponent(handle)}`);
    return (res && res.length > 0) ? res[0] : null;
  },

  async getUserRating(handle) {
    if (!handle) return null;
    return this._fetch(`user.rating?handle=${encodeURIComponent(handle)}`);
  },

  async getContestList() {
    return new Promise((resolve) => {
      chrome.storage.local.get(["cf_contest_list_cache"], async (data) => {
        const cache = data.cf_contest_list_cache;
        const now = Date.now();
        if (cache && cache.cachedAt && now - cache.cachedAt < 24 * 60 * 60 * 1000) {
          resolve(cache.contests);
          return;
        }

        const contests = await this._fetch(`contest.list?gym=false`);
        if (contests && Array.isArray(contests)) {
          chrome.storage.local.set({
            cf_contest_list_cache: {
              cachedAt: now,
              contests
            }
          });
          resolve(contests);
        } else {
          resolve(cache ? cache.contests : null);
        }
      });
    });
  },

  async getProblemsetProblems() {
    return new Promise((resolve) => {
      chrome.storage.local.get(["cf_problemset_cache"], async (data) => {
        const cache = data.cf_problemset_cache;
        const now = Date.now();
        if (cache && cache.cachedAt && now - cache.cachedAt < 24 * 60 * 60 * 1000) {
          resolve(cache.problems);
          return;
        }

        const problems = await this._fetch(`problemset.problems?tags=`);
        if (problems && problems.problems) {
          chrome.storage.local.set({
            cf_problemset_cache: {
              cachedAt: now,
              problems: problems.problems
            }
          });
          resolve(problems.problems);
        } else {
          resolve(null);
        }
      });
    });
  }
};

if (typeof self !== 'undefined') { self.CFApi = CFApi; }
if (typeof window !== 'undefined') { window.CFApi = CFApi; }
