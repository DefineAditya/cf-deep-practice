importScripts('../utils/storage.js', '../utils/cf-api.js', '../utils/elo.js', '../utils/sqi.js');

chrome.runtime.onInstalled.addListener(async (details) => {
  await Storage.initializeDefaults();
  
  if (details.reason === "update") {
    const data = await chrome.storage.local.get(["schema_version"]);
    if (data.schema_version < 1) {
      await chrome.storage.local.set({ schema_version: 1 });
    }
  }

  chrome.alarms.create("revisit_check", {
    periodInMinutes: 24 * 60
  });
  chrome.alarms.create("elo_decay_check", {
    periodInMinutes: 24 * 60
  });
  chrome.alarms.create("solve_history_sync", {
    periodInMinutes: 30
  });
  Storage.getSettings().then(s => {
    if (s.cfHandle) refreshSolveHistoryDelta(s.cfHandle);
  });
});

chrome.runtime.onStartup.addListener(() => {
  Storage.getSettings().then(s => {
    if (s.cfHandle) refreshSolveHistoryDelta(s.cfHandle);
  });
});

async function checkEloDecay() {
  const settings = await Storage.getSettings();
  const allSessions = await Storage.getSessions();
  const lastSessionDate = allSessions.length > 0 ? allSessions[allSessions.length - 1].startedAt : null;

  if (!lastSessionDate) return;

  const daysSinceLastSession = Math.floor(
    (Date.now() - new Date(lastSessionDate).getTime()) / 86400000
  );

  if (daysSinceLastSession <= 7) return;

  const todayIso = new Date().toISOString().split('T')[0];
  const alreadyAppliedDecay = settings.lastDecayAppliedDate === todayIso;
  
  if (!alreadyAppliedDecay) {
    await Storage.saveSettings({
      ...settings,
      cpElo: Math.max(800, (settings.cpElo || 1500) - 5),
      lastDecayAppliedDate: todayIso
    });
    chrome.notifications.create({
      type: "basic",
      iconUrl: "../icons/icon48.png",
      title: "CF Deep Practice — Rank Decay",
      message: "Your CP Elo decayed by 5 due to inactivity. Get back to practicing."
    });
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "revisit_check") {
    await checkRevisitQueue();
  } else if (alarm.name === "submission_poll") {
    await pollSubmissions();
  } else if (alarm.name === "elo_decay_check") {
    await checkEloDecay();
  } else if (alarm.name === "solve_history_sync") {
    const s = await Storage.getSettings();
    if (s.cfHandle) await refreshSolveHistoryDelta(s.cfHandle);
  } else if (alarm.name === "contest_end") {
    chrome.tabs.query({ url: "*://*/contest/contest.html*" }, (tabs) => {
      for (const tab of tabs) {
        chrome.tabs.sendMessage(tab.id, { type: "CONTEST_END_ALARM" }).catch(() => {});
      }
    });
  }
});

async function fetchFullSolveHistory(handle) {
  const solvedProblemIds = new Set();
  let from = 1;

  while (true) {
    const url = `https://codeforces.com/api/user.status?handle=${handle}&from=${from}&count=10000`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.status !== "OK") throw new Error(`CF API error: ${data.comment}`);

    const submissions = data.result;
    for (const sub of submissions) {
      if (sub.verdict === "OK") {
        const pid = String(sub.problem.contestId) + sub.problem.index;
        solvedProblemIds.add(pid);
      }
    }

    if (submissions.length < 10000) break;
    from += 10000;
  }

  await Storage.saveSolvedCache({
    solvedIds: [...solvedProblemIds],
    lastFullSyncAt: Date.now(),
    handle
  });
}

async function refreshSolveHistoryDelta(handle) {
  const cache = await Storage.getSolvedCache();
  if (!cache || cache.handle !== handle) return;

  const url = `https://codeforces.com/api/user.status?handle=${handle}&from=1&count=200`;
  try {
    const response = await fetch(url);
    const data = await response.json();

    if (data.status !== "OK") return;

    const newSolvedIds = new Set(cache.solvedIds);
    for (const sub of data.result) {
      if (sub.verdict === "OK") {
        const pid = String(sub.problem.contestId) + sub.problem.index;
        newSolvedIds.add(pid);
      }
    }

    await Storage.saveSolvedCache({
      ...cache,
      solvedIds: [...newSolvedIds],
      lastDeltaSyncAt: Date.now()
    });
  } catch (e) {
    console.error("Delta sync failed", e);
  }
}

async function checkRevisitQueue() {
  const queue = await Storage.getRevisitQueue();
  const today = new Date().toISOString().split('T')[0];
  
  for (const item of queue) {
    if (item.nextRevisitDate <= today) {
      chrome.notifications.create({
        type: "basic",
        iconUrl: "../icons/icon128.png",
        title: "CF Deep Practice — Revisit Due",
        message: `Time to revisit: ${item.problemName || item.problemId}`
      });
    }
  }
}

chrome.notifications.onClicked.addListener(async (notificationId) => {
  chrome.tabs.create({ url: "https://codeforces.com/problemset" });
});

async function pollSubmissions() {
  const session = await Storage.getActiveSession();
  if (!session || session.status !== "in_progress") {
    chrome.alarms.clear("submission_poll");
    return;
  }
  
  const settings = await Storage.getSettings();
  if (!settings.cfHandle) return;

  const submissions = await CFApi.getRecentSubmissions(settings.cfHandle, 10);
  if (!submissions) {
    chrome.tabs.query({ url: "*://codeforces.com/*" }, (tabs) => {
      for (const tab of tabs) {
        chrome.tabs.sendMessage(tab.id, { type: "POLL_ERROR" }).catch(err => {});
      }
    });
    return;
  }
  
  const newSubmissions = submissions.filter(s => {
    if ((s.problem.contestId + s.problem.index) !== session.problemId) return false;
    if (session.startSubmissionId) {
      return s.id > session.startSubmissionId;
    } else {
      return (s.creationTimeSeconds * 1000) > session.startedAt;
    }
  });

  if (newSubmissions.length > 0) {
    chrome.tabs.query({ url: "*://codeforces.com/*" }, (tabs) => {
      for (const tab of tabs) {
        chrome.tabs.sendMessage(tab.id, {
          type: "NEW_SUBMISSIONS",
          submissions: newSubmissions.map(s => ({
            submissionId: s.id,
            verdict: s.verdict || "TESTING",
            time: s.creationTimeSeconds * 1000,
            msFromSessionStart: (s.creationTimeSeconds * 1000) - session.startedAt,
            attemptIndex: session.attempts.length - 1
          }))
        }).catch(err => {});
      }
    });
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "START_POLLING") {
    Storage.getSettings().then(settings => {
      chrome.alarms.create("submission_poll", {
        periodInMinutes: Math.max(15, settings.apiPollIntervalSeconds) / 60
      });
      sendResponse({ success: true });
    });
    return true; 
  } else if (message.type === "STOP_POLLING") {
    chrome.alarms.clear("submission_poll");
    sendResponse({ success: true });
  } else if (message.type === "GET_SETTINGS") {
    Storage.getSettings().then(settings => {
      sendResponse(settings);
    });
    return true;
  } else if (message.type === "FORCE_POLL") {
    pollSubmissions().then(() => sendResponse({ success: true }));
    return true;
  } else if (message.type === "SAVE_SESSION") {
    Storage.saveSession(message.session).then(() => {
      sendResponse({ success: true });
    });
    return true;
  } else if (message.type === "OPEN_DASHBOARD") {
    chrome.tabs.create({ url: `dashboard/dashboard.html?highlight=${message.sessionId}` });
    sendResponse({ success: true });
  } else if (message.type === "FETCH_FULL_HISTORY") {
    fetchFullSolveHistory(message.handle)
      .then(() => sendResponse({ success: true }))
      .catch((e) => sendResponse({ success: false, error: e.message }));
    return true;
  } else if (message.type === "CREATE_CONTEST_ALARM") {
    chrome.alarms.create("contest_end", { when: message.when });
    sendResponse({ success: true });
  } else if (message.type === "CLEAR_CONTEST_ALARM") {
    chrome.alarms.clear("contest_end");
    sendResponse({ success: true });
  }
});
