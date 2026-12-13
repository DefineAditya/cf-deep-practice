let activeContest = null;
const problemTabs = new Map();
let pollInterval = null;

function isSpecialProblem(p) {
  if (!p) return false;
  if (p.tags && Array.isArray(p.tags)) {
    for (const t of p.tags) {
      const lower = t.toLowerCase();
      if (lower.startsWith('*') || lower.includes('special')) {
        return true;
      }
    }
  }
  if (p.name) {
    const nameLower = p.name.toLowerCase();
    if (nameLower.includes('april fool') || nameLower.includes('kotlin') || nameLower.includes('q#')) {
      return true;
    }
  }
  return false;
}

function selectBiasedProblem(problems) {
  if (!problems || problems.length === 0) return null;
  if (problems.length === 1) return problems[0];

  let totalWeight = 0;
  const weights = new Float64Array(problems.length);
  for (let i = 0; i < problems.length; i++) {
    const cId = Math.max(1, problems[i].contestId || 1);
    const w = Math.pow(cId, 2.5);
    weights[i] = w;
    totalWeight += w;
  }

  let r = Math.random() * totalWeight;
  for (let i = 0; i < problems.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      return problems[i];
    }
  }
  return problems[problems.length - 1];
}

document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('btn-end-early').addEventListener('click', handleEndEarly);
  document.getElementById('btn-pause-contest').addEventListener('click', handlePauseToggle);
  const discardBtn = document.getElementById('btn-discard-contest');
  if (discardBtn) {
    discardBtn.addEventListener('click', handleDiscardContest);
  }
  
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "CONTEST_END_ALARM") {
      handleTimerEnd();
    }
  });

  await loadContestState();
  
  if (activeContest && activeContest.status === "in_progress") {
    pollInterval = setInterval(loadContestState, 2000);
  }
});

async function loadContestState() {
  activeContest = await window.Storage.getActiveContest();
  if (!activeContest) {
    const allContests = await window.Storage.getAllContests();
    if (allContests && allContests.length > 0) {
      await repairContestsAndElo();
      const updated = await window.Storage.getAllContests();
      const latest = updated[updated.length - 1];
      const settings = await window.Storage.getSettings();
      renderContestSummary(latest, settings.cpElo, settings.cpElo - (latest.netEloDelta || 0));
      return;
    }
    document.querySelector('.main-content').innerHTML = `<h3>No active contest.</h3>`;
    return;
  }
  
  if (activeContest.status === "in_progress") {
    // Sync any solved sessions from storage into contest problems
    const allSessions = await window.Storage.getSessions();
    let contestChanged = false;
    activeContest.problems.forEach(p => {
      let s = p.sessionId ? allSessions.find(sess => sess.sessionId === p.sessionId) : null;
      if (!s) {
        s = allSessions.slice().reverse().find(sess =>
          sess.problemId === p.problemId &&
          sess.mode === "contest" &&
          sess.startedAt >= activeContest.startedAt - 300000
        );
        if (s) {
          p.sessionId = s.sessionId;
          contestChanged = true;
        }
      }
      if (s && (s.status === "ac" || s.submissions?.some(sub => sub.verdict === "OK"))) {
        if (p.verdict !== "ac" || p.sqi !== s.sqi) {
          p.verdict = "ac";
          p.sqi = s.sqi;
          contestChanged = true;
          const openInterval = p.timerIntervals?.find(i => i.endedAt === null);
          if (openInterval) {
            openInterval.endedAt = Date.now();
            p.totalActiveTime = (p.timerIntervals || [])
              .filter(i => i.endedAt !== null)
              .reduce((sum, i) => sum + (i.endedAt - i.startedAt), 0);
          }
        }
      }
    });
    if (contestChanged) {
      await window.Storage.saveActiveContest(activeContest);
    }

    renderNavigationPanel(activeContest);
    updateContestCountdown(activeContest);
    
    const pauseBtn = document.getElementById('btn-pause-contest');
    if (activeContest.isPaused) {
      pauseBtn.innerText = "Resume";
      pauseBtn.style.background = "var(--cyan)";
      pauseBtn.style.color = "var(--bg-color)";
      document.getElementById('countdown').innerText = "PAUSED";
    } else {
      pauseBtn.innerText = "Pause";
      pauseBtn.style.background = "transparent";
      pauseBtn.style.color = "var(--text-main)";
      
      const remaining = (activeContest.startedAt + activeContest.durationMinutes * 60000) - Date.now();
      if (remaining <= 0) {
        handleTimerEnd();
      }
    }
  } else {
    // Already ended
    if (pollInterval) clearInterval(pollInterval);
    const settings = await window.Storage.getSettings();
    renderContestSummary(activeContest, settings.cpElo, settings.cpElo - activeContest.netEloDelta);
  }
}

function renderNavigationPanel(contest) {
  const list = document.getElementById('problem-list');
  list.innerHTML = '';
  
  let solvedCount = 0;
  
  const currentSlot = getActiveSlot(contest);
  
  contest.problems.forEach(p => {
    const row = document.createElement('div');
    row.className = `problem-row ${p.slot === currentSlot ? 'active' : ''}`;
    row.onclick = () => onSlotClick(p.slot);
    
    let icon = '';
    let iconClass = '';
    
    if (p.verdict === "ac") {
      icon = '✓'; iconClass = 'ac';
      solvedCount++;
    } else if (p.verdict === "abandoned") {
      icon = '✕'; iconClass = 'abandoned';
    } else if (p.slot === currentSlot) {
      icon = '●'; iconClass = 'active-pulse';
    } else if (p.timerStartedAt !== null) {
      icon = '○'; iconClass = 'started';
    } else {
      icon = '–'; iconClass = 'muted';
    }
    
    const timeStr = p.timerStartedAt === null ? '–:––:––' : formatHHMMSS(getActiveProblemTime(p));
    
    row.innerHTML = `
      <div class="slot-label">${p.slot}</div>
      <div class="status-icon ${iconClass}">${icon}</div>
      <div class="problem-time">${timeStr}</div>
      ${p.verdict !== 'ac' && contest.status === 'in_progress' ? `<button class="btn-replace-slot" data-slot="${p.slot}" title="Replace/Reroll Problem" style="margin-left: 8px; background: rgba(255,255,255,0.06); border: 1px solid rgba(236,232,225,0.2); color: var(--text-muted); font-size: 12px; padding: 2px 6px; cursor: pointer; border-radius: 3px;">↺</button>` : ''}
    `;

    if (p.verdict !== "ac" && contest.status === "in_progress") {
      const btnReplace = row.querySelector('.btn-replace-slot');
      if (btnReplace) {
        btnReplace.onclick = (e) => {
          e.stopPropagation();
          handleReplaceSlot(p.slot);
        };
      }
    }

    list.appendChild(row);
  });
  
  document.getElementById('solved-count').innerText = `Solved: ${solvedCount}/${contest.problems.length}`;

  const endBtn = document.getElementById('btn-end-early');
  if (endBtn) {
    if (solvedCount === contest.problems.length && contest.problems.length > 0) {
      endBtn.innerText = "Finish Contest";
      endBtn.className = "btn btn-primary";
      endBtn.style.background = "var(--success)";
      endBtn.style.color = "#000";
    } else {
      endBtn.innerText = "End Early";
      endBtn.className = "btn btn-danger";
      endBtn.style.background = "";
      endBtn.style.color = "";
    }
  }
}

function updateContestCountdown(contest) {
  if (contest.isPaused) return;
  const remainingMs = (contest.startedAt + contest.durationMinutes * 60000) - Date.now();
  const el = document.getElementById('countdown');
  
  if (remainingMs <= 0) {
    el.innerText = "00:00:00";
    el.style.color = "var(--danger)";
    return;
  }
  
  el.innerText = formatHHMMSS(remainingMs);
  if (remainingMs < 300000) { // last 5 minutes
    el.style.color = "var(--danger)";
  } else {
    el.style.color = "#fff";
  }
}

function getActiveSlot(contest) {
  const p = contest.problems.find(p => p.timerIntervals.some(i => i.endedAt === null));
  return p ? p.slot : null;
}

function getActiveProblemTime(problem) {
  const closedTime = problem.timerIntervals
    .filter(i => i.endedAt !== null)
    .reduce((sum, i) => sum + (i.endedAt - i.startedAt), 0);
  
  const openInterval = problem.timerIntervals.find(i => i.endedAt === null);
  const openTime = openInterval ? (Date.now() - openInterval.startedAt) : 0;
  
  return closedTime + openTime;
}

function formatHHMMSS(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function onSlotClick(clickedSlot) {
  if (!activeContest || activeContest.status !== "in_progress" || activeContest.isPaused) return;
  const currentSlot = getActiveSlot(activeContest);
  await switchProblem(activeContest, currentSlot, clickedSlot);
  await openOrFocusProblemTab(activeContest.problems.find(p => p.slot === clickedSlot));
  renderNavigationPanel(activeContest);
}

async function switchProblem(contest, fromSlot, toSlot) {
  if (fromSlot === toSlot) return;
  const now = Date.now();

  if (fromSlot !== null) {
    const fromProblem = contest.problems.find(p => p.slot === fromSlot);
    const openInterval = fromProblem.timerIntervals.find(i => i.endedAt === null);
    if (openInterval) {
      openInterval.endedAt = now;
      fromProblem.totalActiveTime = getActiveProblemTime(fromProblem);
    }
    fromProblem.lastActiveAt = null;
  }

  if (toSlot === null) {
    await window.Storage.setActiveSession(null);
    await window.Storage.saveActiveContest(contest);
    return;
  }

  const toProblem = contest.problems.find(p => p.slot === toSlot);

  if (toProblem.verdict === "ac") {
    await window.Storage.saveActiveContest(contest);
    return;
  }

  if (toProblem.timerStartedAt === null) {
    toProblem.timerStartedAt = now;
    const session = createContestSession(toProblem, contest);
    toProblem.sessionId = session.sessionId;
    await window.Storage.saveSession(session);
    await window.Storage.setActiveSession(session);
  } else {
    const session = await window.Storage.getSessionById(toProblem.sessionId);
    if (session && toProblem.timerIntervals.length > 0) {
      const lastEndedAt = toProblem.timerIntervals[toProblem.timerIntervals.length - 1].endedAt;
      if (lastEndedAt) {
        const pausedDuration = now - lastEndedAt;
        session.startedAt += pausedDuration;
        const attempt = session.attempts[session.attempts.length - 1];
        if (attempt.phase1StartedAt !== null) attempt.phase1StartedAt += pausedDuration;
        if (attempt.phase1EndedAt !== null) attempt.phase1EndedAt += pausedDuration;
        if (attempt.phase2StartedAt !== null) attempt.phase2StartedAt += pausedDuration;
        if (attempt.phase2EndedAt !== null) attempt.phase2EndedAt += pausedDuration;
        
        await window.Storage.updateSessionInStorage(session);
      }
    }
    await window.Storage.setActiveSession(session);
  }

  toProblem.timerIntervals.push({ startedAt: now, endedAt: null });
  toProblem.lastActiveAt = now;
  toProblem.phase = toProblem.phase === "not_started" ? "phase1" : toProblem.phase;

  await window.Storage.saveActiveContest(contest);
}

function createContestSession(problem, contest) {
  return {
    sessionId: "session_contest_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9),
    problemId: problem.problemId,
    problemName: problem.problemName,
    problemRating: problem.problemRating,
    problemTags: [], // Not cached in contest generation to save space, but ok
    url: problem.url,
    startedAt: Date.now(),
    endedAt: null,
    mode: "contest",
    status: "in_progress",
    attempts: [{
      attemptIndex: 0,
      phase1StartedAt: Date.now(),
      phase1EndedAt: null,
      phase1Duration: null,
      phase1Correct: null,
      phase2StartedAt: null,
      phase2EndedAt: null,
      phase2Duration: null,
      editorialAvailableFromStart: false,
      wasAbandoned: false
    }],
    hintUsed: false,
    editorialOpened: false,
    editorialOpenedAt: null,
    submissions: []
  };
}

async function openOrFocusProblemTab(problem) {
  const existingTabId = problemTabs.get(problem.slot);
  if (existingTabId) {
    try {
      await chrome.tabs.update(existingTabId, { active: true });
      const tab = await chrome.tabs.get(existingTabId);
      await chrome.windows.update(tab.windowId, { focused: true });
      return existingTabId;
    } catch {
      problemTabs.delete(problem.slot);
    }
  }
  const tab = await chrome.tabs.create({ url: problem.url, active: true });
  problemTabs.set(problem.slot, tab.id);
  return tab.id;
}

async function handlePauseToggle() {
  if (!activeContest || activeContest.status !== "in_progress") return;
  const now = Date.now();
  
  if (!activeContest.isPaused) {
    activeContest.isPaused = true;
    activeContest.lastPausedAt = now;
    
    const activeSlot = getActiveSlot(activeContest);
    if (activeSlot) {
      activeContest.pausedActiveSlot = activeSlot;
      await switchProblem(activeContest, activeSlot, null);
    } else {
      await window.Storage.saveActiveContest(activeContest);
    }
    
    chrome.runtime.sendMessage({ type: "CLEAR_CONTEST_ALARM" });
  } else {
    activeContest.isPaused = false;
    const pausedDuration = now - activeContest.lastPausedAt;
    activeContest.totalPausedMs = (activeContest.totalPausedMs || 0) + pausedDuration;
    activeContest.startedAt += pausedDuration;
    activeContest.lastPausedAt = null;
    
    if (activeContest.pausedActiveSlot) {
      const slot = activeContest.pausedActiveSlot;
      activeContest.pausedActiveSlot = null;
      await switchProblem(activeContest, null, slot);
    } else {
      await window.Storage.saveActiveContest(activeContest);
    }
    
    const newEndTime = activeContest.startedAt + (activeContest.durationMinutes * 60000);
    chrome.runtime.sendMessage({ type: "CREATE_CONTEST_ALARM", when: newEndTime });
  }
  
  loadContestState();
}

async function handleReplaceSlot(slot) {
  if (!activeContest || activeContest.status !== "in_progress") return;
  const pIdx = activeContest.problems.findIndex(p => p.slot === slot);
  if (pIdx === -1) return;
  const oldProb = activeContest.problems[pIdx];
  if (oldProb.verdict === "ac") {
    alert("This problem is already solved and cannot be replaced.");
    return;
  }

  const confirmMsg = `Replace problem in Slot ${slot}?` +
    (oldProb.problemRating ? ` (Current Rating: ${oldProb.problemRating})` : '') +
    `\n\nA new non-special problem with similar difficulty will be selected.`;
  if (!confirm(confirmMsg)) return;

  const problems = await window.CFApi.getProblemsetProblems();
  if (!problems || problems.length === 0) {
    alert("Failed to load problemset from Codeforces. Please check your internet connection.");
    return;
  }

  const solvedCache = await window.Storage.getSolvedCache();
  const matchedIds = await window.Storage.getMatchedProblemIds();
  const currentContestIds = new Set(activeContest.problems.map(p => p.problemId));

  const excluded = new Set([
    ...(solvedCache?.solvedIds ?? []),
    ...matchedIds,
    ...currentContestIds
  ]);

  const targetRating = oldProb.problemRating || 1500;

  // Attempt 1: ±100 tolerance
  let eligible = problems.filter(p =>
    p.contestId != null &&
    !excluded.has(String(p.contestId) + p.index) &&
    !isSpecialProblem(p) &&
    p.rating != null &&
    Math.abs(p.rating - targetRating) <= 100
  );

  // Attempt 2: ±300 tolerance
  if (eligible.length === 0) {
    eligible = problems.filter(p =>
      p.contestId != null &&
      !excluded.has(String(p.contestId) + p.index) &&
      !isSpecialProblem(p) &&
      p.rating != null &&
      Math.abs(p.rating - targetRating) <= 300
    );
  }

  // Attempt 3: Any valid non-special problem
  if (eligible.length === 0) {
    eligible = problems.filter(p =>
      p.contestId != null &&
      !excluded.has(String(p.contestId) + p.index) &&
      !isSpecialProblem(p)
    );
  }

  if (eligible.length === 0) {
    alert("Could not find an alternative problem matching this rating.");
    return;
  }

  const newProb = selectBiasedProblem(eligible);

  // If the old problem had an active interval or session, clean it up
  const activeSlot = getActiveSlot(activeContest);
  if (activeSlot === slot) {
    await switchProblem(activeContest, slot, null);
  }

  if (oldProb.sessionId) {
    const allSessions = await window.Storage.getSessions();
    const filteredSessions = allSessions.filter(s => s.sessionId !== oldProb.sessionId);
    await window.Storage.set({ sessions: filteredSessions });
  }

  const tabId = problemTabs.get(slot);
  if (tabId) {
    try {
      await chrome.tabs.remove(tabId);
    } catch (_) {}
    problemTabs.delete(slot);
  }

  activeContest.problems[pIdx] = {
    slot: slot,
    problemId: String(newProb.contestId) + newProb.index,
    problemName: newProb.name,
    problemRating: newProb.rating,
    url: `https://codeforces.com/contest/${newProb.contestId}/problem/${newProb.index}`,
    timerStartedAt: null,
    lastActiveAt: null,
    timerIntervals: [],
    totalActiveTime: 0,
    verdict: "unsolved",
    phase: "not_started",
    sessionId: null,
    sqi: null
  };

  await window.Storage.saveActiveContest(activeContest);
  renderNavigationPanel(activeContest);
  alert(`Slot ${slot} successfully replaced with: ${newProb.name} (${newProb.rating || 'Rating Hidden'}).`);
}

async function handleDiscardContest() {
  if (!activeContest) return;
  const confirmed = confirm(
    "Discard this contest?\n\nThis will terminate the contest immediately with NO Elo penalty and NO upsolve debt. Any sessions created for this contest will be cleared."
  );
  if (!confirmed) return;

  if (pollInterval) clearInterval(pollInterval);
  chrome.runtime.sendMessage({ type: "CLEAR_CONTEST_ALARM" });

  const activeSession = await window.Storage.getActiveSession();
  if (activeSession && (activeSession.mode === "contest" || activeContest.problems.some(p => p.sessionId === activeSession.sessionId))) {
    await window.Storage.clearActiveSession();
  }

  const contestProblemIds = new Set(activeContest.problems.map(p => p.problemId));
  const contestSessionIds = new Set(activeContest.problems.map(p => p.sessionId).filter(Boolean));

  const allSessions = await window.Storage.getSessions();
  const cleanedSessions = allSessions.filter(s =>
    !contestSessionIds.has(s.sessionId) &&
    !(s.mode === "contest" && contestProblemIds.has(s.problemId) && s.startedAt >= activeContest.startedAt - 300000)
  );
  await window.Storage.set({ sessions: cleanedSessions });

  let debt = await window.Storage.getUpsolveDebt();
  const newDebt = debt.filter(id => !contestProblemIds.has(id));
  if (newDebt.length !== debt.length) {
    await window.Storage.setUpsolveDebt(newDebt);
  }

  await window.Storage.saveActiveContest(null);

  alert("Contest discarded with no penalties.");
  window.location.href = "../dashboard/dashboard.html";
}

async function handleEndEarly() {
  const unsolved = activeContest.problems.filter(p => p.verdict !== "ac").length;
  const msg = unsolved > 0
    ? `You have ${unsolved} unsolved problem(s). Are you sure you want to finish the contest? Unsolved problems will be marked as abandoned.`
    : `All problems solved! Are you sure you want to finish the contest?`;
  if (confirm(msg)) {
    await endContest(activeContest, "manual");
  }
}

async function handleTimerEnd() {
  if (activeContest && activeContest.status === "in_progress") {
    await endContest(activeContest, "timer");
  }
}

async function endContest(contest, reason) {
  if (pollInterval) clearInterval(pollInterval);
  const now = Date.now();

  const activeProblem = contest.problems.find(p => p.timerIntervals.some(i => i.endedAt === null));
  if (activeProblem) {
    const openInterval = activeProblem.timerIntervals.find(i => i.endedAt === null);
    openInterval.endedAt = now;
    activeProblem.totalActiveTime = getActiveProblemTime(activeProblem);
  }

  // If paused when contest ends, account for current pause
  if (contest.isPaused && contest.lastPausedAt) {
    const currentPause = now - contest.lastPausedAt;
    contest.totalPausedMs = (contest.totalPausedMs || 0) + currentPause;
    contest.startedAt += currentPause;
    contest.isPaused = false;
    contest.lastPausedAt = null;
  }

  contest.totalActiveTime = Math.max(0, now - contest.startedAt);

  let upsolveDebt = await window.Storage.getUpsolveDebt();
  let debtChanged = false;
  const allSessions = await window.Storage.getSessions();

  for (const problem of contest.problems) {
    let session = null;
    if (problem.sessionId) {
      session = await window.Storage.getSessionById(problem.sessionId);
    }
    if (!session) {
      session = allSessions.slice().reverse().find(s =>
        s.problemId === problem.problemId &&
        s.mode === "contest" &&
        s.startedAt >= contest.startedAt - 600000
      );
      if (session) {
        problem.sessionId = session.sessionId;
      }
    }

    const isAc = session && (session.status === "ac" || session.submissions?.some(sub => sub.verdict === "OK"));

    if (isAc) {
      problem.verdict = "ac";
      if (session.sqi == null && window.computeSQI) {
        const sqiRes = window.computeSQI(session, allSessions);
        session.sqi = sqiRes.sqi;
        await window.Storage.updateSessionInStorage(session);
      }
      problem.sqi = session.sqi ?? 75;
      if (!problem.totalActiveTime || problem.totalActiveTime === 0) {
        problem.totalActiveTime = (session.endedAt && session.startedAt) ? (session.endedAt - session.startedAt) : 0;
      }
      if (upsolveDebt.includes(problem.problemId)) {
        upsolveDebt = upsolveDebt.filter(id => id !== problem.problemId);
        debtChanged = true;
      }
    } else {
      problem.verdict = "abandoned";
      problem.phase = "abandoned";
      if (!upsolveDebt.includes(problem.problemId)) {
        upsolveDebt.push(problem.problemId);
        debtChanged = true;
      }

      if (session) {
        session.status = "abandoned";
        session.endedAt = session.endedAt || now;
        if (session.sqi == null && window.computeSQI) {
          const sqiResult = window.computeSQI(session, allSessions);
          session.sqi = sqiResult ? sqiResult.sqi : 40;
        }
        problem.sqi = session.sqi ?? 40;
        await window.Storage.updateSessionInStorage(session);
      } else {
        problem.sqi = 0;
      }
    }
  }

  if (debtChanged) {
    await window.Storage.setUpsolveDebt(upsolveDebt);
  }

  const settings = await window.Storage.getSettings();
  const allPriorSessions = await window.Storage.getSessions();
  const userElo = settings.cpElo || 1500;
  const streakMult = window.Elo.getStreakMultiplier(settings.eloStreak);
  const K = window.Elo.getKFactor(settings.totalSessions, streakMult, "contest");
  let totalEloDelta = 0;

  for (const problem of contest.problems) {
    const actualScore = window.Elo.getActualScore(problem.sqi ?? 0);
    const problemElo = window.Elo.computeProblemElo(problem.problemRating, allPriorSessions, problem.problemId);
    const { delta } = window.Elo.computeEloDelta(userElo, problemElo, actualScore, K, problem.sqi ?? 0);
    problem.eloDelta = delta;
    totalEloDelta += problem.eloDelta;
  }

  const solvedProblems = contest.problems.filter(p => p.verdict === "ac" && p.sqi !== null);
  const totalWeight = solvedProblems.reduce((sum, p) => sum + (p.problemRating || 1500), 0);
  const weightedSQI = totalWeight > 0
    ? solvedProblems.reduce((sum, p) => sum + p.sqi * (p.problemRating || 1500), 0) / totalWeight
    : 0;

  const oldElo = userElo;
  const newElo = Math.max(800, oldElo + totalEloDelta);
  contest.netEloDelta = totalEloDelta;
  contest.weightedSQI = Math.round(weightedSQI * 10) / 10;
  contest.endedAt = now;
  contest.status = "completed";

  await window.Storage.saveSettings({ ...settings, cpElo: newElo, totalSessions: (settings.totalSessions || 0) + 1 });
  await window.Storage.appendContestToStorage(contest);
  await window.Storage.saveActiveContest(null);
  await window.Storage.clearActiveSession();
  
  chrome.runtime.sendMessage({ type: "CLEAR_CONTEST_ALARM" });

  renderContestSummary(contest, newElo, oldElo);
}

function renderContestSummary(contest, newElo, oldElo) {
  document.getElementById('contest-layout').style.display = 'none';
  const summary = document.getElementById('summary-layout');
  summary.style.display = 'block';
  
  const playedMs = contest.totalActiveTime != null
    ? contest.totalActiveTime
    : Math.max(0, (contest.endedAt - (contest.startedAt || contest.createdAt)));
  const h = Math.floor(playedMs / 3600000);
  const m = Math.floor((playedMs % 3600000) / 60000);
  
  let rowsHtml = '';
  contest.problems.forEach(p => {
    const isMuted = p.timerStartedAt === null && p.verdict !== "ac";
    const grade = window.SQI ? window.SQI.getSQIGrade(p.sqi || 0).grade : 'F';
    const timeStr = p.totalActiveTime ? formatHHMMSS(p.totalActiveTime) : '00:00:00';
    const eloSign = (p.eloDelta || 0) >= 0 ? '+' : '';
    
    rowsHtml += `
      <tr class="${isMuted ? 'muted' : ''}">
        <td>${p.slot}</td>
        <td>${p.problemName}</td>
        <td>${p.problemRating || 'N/A'}</td>
        <td style="font-weight:bold; color:var(--cyan);">${p.sqi !== null && p.sqi !== undefined ? p.sqi : '–'}</td>
        <td>${grade}</td>
        <td>${timeStr}</td>
        <td style="color: ${(p.eloDelta || 0) >= 0 ? 'var(--success)' : 'var(--danger)'}; font-weight:bold;">${eloSign}${p.eloDelta || 0}</td>
      </tr>
    `;
  });
  
  const rank = window.Elo.getRank(newElo);
  const oldRank = window.Elo.getRank(oldElo);
  
  summary.innerHTML = `
    <div class="summary-header">
      <h2>CONTEST COMPLETE</h2>
      <div>${h}h ${m}m played</div>
    </div>
    <table class="summary-table">
      <thead>
        <tr>
          <th>Slot</th>
          <th>Problem</th>
          <th>Rating</th>
          <th>SQI</th>
          <th>Grade</th>
          <th>Time</th>
          <th>Elo</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
    <div class="summary-footer">
      <div>Contest SQI: <strong>${contest.weightedSQI}</strong> (weighted)</div>
      <div>Net Elo: <strong style="color:${(contest.netEloDelta || 0) >= 0 ? 'var(--success)' : 'var(--danger)'}">${(contest.netEloDelta || 0) >= 0 ? '+' : ''}${contest.netEloDelta || 0}</strong></div>
    </div>
    <div class="elo-bar-container">
      <div class="elo-display"><span style="color:var(--text-muted)">${oldElo}</span> ➔ <span style="color:${rank.color}">${newElo}</span></div>
      <div>${oldRank.name.toUpperCase()} ➔ ${rank.name.toUpperCase()}</div>
      <div class="elo-bar-outer" style="margin-top: 15px;">
        <div class="elo-bar-inner" id="summary-elo-bar" style="background:${rank.color}; box-shadow:0 0 10px ${rank.glow}"></div>
      </div>
    </div>
    <div style="text-align: center; margin-top: 30px; display: flex; justify-content: center; gap: 15px;">
      <button class="btn btn-secondary" id="btn-export-debrief" style="width: auto; font-size: 16px; padding: 10px 24px;">Copy Debrief Markdown</button>
      <button class="btn btn-primary" id="btn-back-dashboard" style="width: auto; font-size: 16px; padding: 10px 24px;">Back to Dashboard</button>
    </div>
  `;
  
  document.getElementById('btn-back-dashboard').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
  });

  document.getElementById('btn-export-debrief').addEventListener('click', async () => {
    const btn = document.getElementById('btn-export-debrief');
    const allSessions = await window.Storage.getSessions();
    let md = '| Problem | Rating | Think | Implement | Debug | Non-OK |\n';
    md += '|---|---|---|---|---|---|\n';
    for (const p of contest.problems) {
      const sess = allSessions.find(s => s.sessionId === p.sessionId || s.problemId === p.problemId);
      const rating = p.problemRating || '-';
      const think = sess && sess.thinkMs != null ? Math.round(sess.thinkMs / 60000) : Math.round((p.totalActiveTime || 0) / 60000);
      const impl = sess && sess.implementMs != null ? Math.round(sess.implementMs / 60000) : '-';
      const dbg = sess && sess.debugMs != null ? Math.round(sess.debugMs / 60000) : 0;
      const nonOk = sess && sess.nonOkCount != null ? sess.nonOkCount : (sess?.submissions?.filter(s => s.verdict !== 'OK')?.length || 0);
      md += `| ${p.slot} | ${rating} | ${think} | ${impl} | ${dbg} | ${nonOk} |\n`;
    }
    await navigator.clipboard.writeText(md);
    btn.innerText = 'Copied to Clipboard!';
    setTimeout(() => { btn.innerText = 'Copy Debrief Markdown'; }, 2000);
  });
  
  setTimeout(() => {
    document.getElementById('summary-elo-bar').style.width = window.Elo.getRankProgress(newElo) + '%';
  }, 100);
}

async function repairContestsAndElo() {
  const contests = await window.Storage.getAllContests();
  if (!contests || contests.length === 0) return false;

  const allSessions = await window.Storage.getSessions();
  let settings = await window.Storage.getSettings();
  let upsolveDebt = await window.Storage.getUpsolveDebt();

  let modified = false;
  let totalEloAdjustment = 0;
  let debtModified = false;

  for (const c of contests) {
    let needsRepair = false;

    for (const p of c.problems) {
      const s = allSessions.find(sess =>
        sess.problemId === p.problemId &&
        (sess.sessionId === p.sessionId || sess.mode === "contest" || (sess.startedAt >= c.startedAt - 600000 && sess.startedAt <= (c.endedAt || Date.now()) + 600000))
      );
      const isAc = s && (s.status === "ac" || s.submissions?.some(sub => sub.verdict === "OK"));
      if (isAc && (p.verdict !== "ac" || p.sqi == null || p.sqi === 0)) {
        needsRepair = true;
        break;
      }
      if (p.sqi == null && p.verdict === "ac") {
        needsRepair = true;
        break;
      }
    }

    if (needsRepair) {
      const oldContestDelta = c.netEloDelta || 0;
      const baseElo = (settings.cpElo || 1500) - oldContestDelta;

      let newTotalDelta = 0;
      const streakMult = window.Elo ? window.Elo.getStreakMultiplier(settings.eloStreak) : 1;
      const K = window.Elo ? window.Elo.getKFactor(settings.totalSessions, streakMult, "contest") : 32;

      for (const p of c.problems) {
        let s = p.sessionId ? allSessions.find(sess => sess.sessionId === p.sessionId) : null;
        if (!s) {
          s = allSessions.slice().reverse().find(sess =>
            sess.problemId === p.problemId &&
            (sess.mode === "contest" || (sess.startedAt >= c.startedAt - 600000 && sess.startedAt <= (c.endedAt || Date.now()) + 600000))
          );
          if (s) p.sessionId = s.sessionId;
        }

        const isAc = s && (s.status === "ac" || s.submissions?.some(sub => sub.verdict === "OK"));

        if (isAc) {
          p.verdict = "ac";
          if (s.sqi == null && window.computeSQI) {
            const sqiRes = window.computeSQI(s, allSessions);
            s.sqi = sqiRes.sqi;
            await window.Storage.updateSessionInStorage(s);
          }
          p.sqi = s.sqi ?? 75;
          if (!p.totalActiveTime || p.totalActiveTime === 0) {
            p.totalActiveTime = (s.endedAt && s.startedAt) ? (s.endedAt - s.startedAt) : 0;
          }
          if (upsolveDebt.includes(p.problemId)) {
            upsolveDebt = upsolveDebt.filter(id => id !== p.problemId);
            debtModified = true;
          }
        } else if (s && (s.status === "abandoned" || s.status === "gave_up")) {
          p.verdict = s.status;
          p.sqi = s.sqi ?? 40;
        } else {
          p.verdict = "abandoned";
          p.sqi = p.sqi != null ? p.sqi : 0;
        }

        if (window.Elo) {
          const actualScore = window.Elo.getActualScore(p.sqi ?? 0);
          const problemElo = window.Elo.computeProblemElo(p.problemRating, allSessions, p.problemId);
          const { delta } = window.Elo.computeEloDelta(baseElo, problemElo, actualScore, K, p.sqi ?? 0);
          p.eloDelta = delta;
          newTotalDelta += p.eloDelta;
        }
      }

      const solvedProblems = c.problems.filter(p => p.verdict === "ac" && p.sqi !== null);
      const totalWeight = solvedProblems.reduce((sum, p) => sum + (p.problemRating || 1500), 0);
      c.weightedSQI = totalWeight > 0
        ? Math.round((solvedProblems.reduce((sum, p) => sum + p.sqi * (p.problemRating || 1500), 0) / totalWeight) * 10) / 10
        : 0;

      c.netEloDelta = newTotalDelta;
      c.status = "completed";

      const totalProblemTime = c.problems.reduce((sum, p) => sum + (p.totalActiveTime || 0), 0);
      if (totalProblemTime > 0) {
        c.totalActiveTime = totalProblemTime;
      }

      totalEloAdjustment += (newTotalDelta - oldContestDelta);
      modified = true;
    }
  }

  if (modified) {
    const updatedElo = Math.max(800, (settings.cpElo || 1500) + totalEloAdjustment);
    settings.cpElo = updatedElo;
    await window.Storage.saveSettings(settings);
    await window.Storage.set({ contests });
    if (debtModified) {
      await window.Storage.setUpsolveDebt(upsolveDebt);
    }
    return true;
  }
  return false;
}
