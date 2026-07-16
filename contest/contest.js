let activeContest = null;
const problemTabs = new Map();
let pollInterval = null;

document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('btn-end-early').addEventListener('click', handleEndEarly);
  document.getElementById('btn-pause-contest').addEventListener('click', handlePauseToggle);
  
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
    document.querySelector('.main-content').innerHTML = `<h3>No active contest.</h3>`;
    return;
  }
  
  if (activeContest.status === "in_progress") {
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
    `;
    list.appendChild(row);
  });
  
  document.getElementById('solved-count').innerText = `Solved: ${solvedCount}/${contest.problems.length}`;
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

async function handleEndEarly() {
  if (confirm("Are you sure you want to end the contest early? Unsolved problems will be marked as abandoned.")) {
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

  let upsolveDebt = await window.Storage.getUpsolveDebt();
  let debtAdded = false;

  for (const problem of contest.problems) {
    if (problem.verdict !== "ac") {
      if (!upsolveDebt.includes(problem.problemId)) {
        upsolveDebt.push(problem.problemId);
        debtAdded = true;
      }
      problem.verdict = "abandoned";
      problem.phase = "abandoned";

      if (problem.sessionId) {
        const session = await window.Storage.getSessionById(problem.sessionId);
        session.status = "abandoned";
        session.endedAt = now;
        const priorSessions = await window.Storage.getSessions();
        const sqiResult = window.computeSQI ? window.computeSQI(session, priorSessions) : null;
        if (sqiResult) {
          session.sqi = sqiResult.sqi;
          problem.sqi = sqiResult.sqi;
        } else { problem.sqi = 40; }
        await window.Storage.updateSessionInStorage(session);
      } else {
        problem.sqi = 0;
      }
    }
  }

  if (debtAdded) {
    await window.Storage.setUpsolveDebt(upsolveDebt);
  }

  const settings = await window.Storage.getSettings();
  const allPriorSessions = await window.Storage.getSessions();
  let totalEloDelta = 0;

  for (const problem of contest.problems) {
    const actualScore = window.Elo.getActualScore(problem.sqi ?? 0);
    const problemElo = window.Elo.computeProblemElo(problem.problemRating, allPriorSessions, problem.problemId);
    const streakMult = window.Elo.getStreakMultiplier(settings.eloStreak);
    const K = window.Elo.getKFactor(settings.totalSessions, streakMult, "contest");
    const { delta } = window.Elo.computeEloDelta(settings.cpElo || 1500, problemElo, actualScore, K, problem.sqi ?? 0);
    problem.eloDelta = delta;
    totalEloDelta += problem.eloDelta;
  }

  const solvedProblems = contest.problems.filter(p => p.sqi !== null);
  const totalWeight = solvedProblems.reduce((sum, p) => sum + p.problemRating, 0);
  const weightedSQI = totalWeight > 0
    ? solvedProblems.reduce((sum, p) => sum + p.sqi * p.problemRating, 0) / totalWeight
    : 0;

  const oldElo = settings.cpElo || 1500;
  const newElo = Math.max(800, oldElo + totalEloDelta);
  contest.netEloDelta = totalEloDelta;
  contest.weightedSQI = Math.round(weightedSQI * 10) / 10;
  contest.endedAt = now;
  contest.status = reason === "timer" ? "completed" : "abandoned";

  await window.Storage.saveSettings({ ...settings, cpElo: newElo, totalSessions: settings.totalSessions + 1 });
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
  
  const playedMs = contest.endedAt - contest.createdAt;
  const h = Math.floor(playedMs / 3600000);
  const m = Math.floor((playedMs % 3600000) / 60000);
  
  let rowsHtml = '';
  contest.problems.forEach(p => {
    const isMuted = p.timerStartedAt === null;
    const grade = window.SQI ? window.SQI.getSQIGrade(p.sqi || 0).grade : 'F';
    const timeStr = isMuted ? '00:00:00' : formatHHMMSS(p.totalActiveTime);
    const eloSign = p.eloDelta >= 0 ? '+' : '';
    
    rowsHtml += `
      <tr class="${isMuted ? 'muted' : ''}">
        <td>${p.slot}</td>
        <td>${p.problemName}</td>
        <td>${p.problemRating || 'N/A'}</td>
        <td>${p.sqi !== null ? p.sqi : '–'}</td>
        <td>${grade}</td>
        <td>${timeStr}</td>
        <td style="color: ${p.eloDelta >= 0 ? 'var(--success)' : 'var(--danger)'}">${eloSign}${p.eloDelta}</td>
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
      <div>Net Elo: <strong>${contest.netEloDelta >= 0 ? '+' : ''}${contest.netEloDelta}</strong></div>
    </div>
    <div class="elo-bar-container">
      <div class="elo-display"><span style="color:var(--text-muted)">${oldElo}</span> ➔ <span style="color:${rank.color}">${newElo}</span></div>
      <div>${oldRank.name.toUpperCase()} ➔ ${rank.name.toUpperCase()}</div>
      <div class="elo-bar-outer" style="margin-top: 15px;">
        <div class="elo-bar-inner" id="summary-elo-bar" style="background:${rank.color}; box-shadow:0 0 10px ${rank.glow}"></div>
      </div>
    </div>
    <div style="text-align: center; margin-top: 30px;">
      <button class="btn btn-primary" id="btn-back-dashboard">Back to Dashboard</button>
    </div>
  `;
  
  document.getElementById('btn-back-dashboard').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
  });
  
  setTimeout(() => {
    document.getElementById('summary-elo-bar').style.width = window.Elo.getRankProgress(newElo) + '%';
  }, 100);
}
