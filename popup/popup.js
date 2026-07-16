let timerInterval = null;

document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('btn-dashboard').onclick = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard/dashboard.html") });
  };
  document.getElementById('btn-settings').onclick = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard/dashboard.html") });
  };

  document.getElementById('btn-find-match').onclick = async () => {
    const s = await window.Storage.getActiveSession();
    const c = await window.Storage.getActiveContest();
    if (s && s.status === "in_progress") {
      alert("You have an active session. End it before starting a new match.");
      return;
    }
    if (c && c.status === "in_progress") {
      alert("You have an active contest in progress. End it before starting a new match.");
      return;
    }
    const settings = await window.Storage.getSettings();
    if (!settings.cfHandle) {
      alert("Set your CF handle in Settings first.");
      return;
    }
    const cache = await window.Storage.getSolvedCache();
    if (!cache) {
      alert("Solve cache is syncing or missing. Trigger sync in settings first.");
      return;
    }
    chrome.tabs.create({ url: chrome.runtime.getURL("matchmaking/match.html") });
  };

  const contest = await window.Storage.getActiveContest();
  const session = await window.Storage.getActiveSession();
  const content = document.getElementById('content');

  if (contest && contest.status === "in_progress") {
    const solved = contest.problems.filter(p => p.verdict === "ac").length;
    const remainingMs = (contest.startedAt + contest.durationMinutes * 60000) - Date.now();
    content.innerHTML = `
      <div style="background:#1e293b; border:1px solid #00d4ff; padding:15px; border-radius:6px; text-align:center;">
        <h4 style="color:#00d4ff; margin:0 0 10px 0;">CONTEST IN PROGRESS</h4>
        <div id="contest-timer" style="font-size:24px; font-weight:bold; font-family:monospace; margin-bottom:10px;">--:--:--</div>
        <div style="color:#94a3b8; font-size:12px; margin-bottom:15px;">Solved: ${solved}/${contest.problems.length}</div>
        <button id="btn-return-contest" style="background:#00d4ff; color:#000; border:none; padding:8px 16px; border-radius:4px; font-weight:bold; cursor:pointer; width:100%;">Return to Contest</button>
      </div>
    `;
    
    document.getElementById('btn-return-contest').onclick = () => {
      chrome.tabs.query({ url: chrome.runtime.getURL("contest/contest.html") }, (tabs) => {
        if (tabs.length > 0) {
          chrome.tabs.update(tabs[0].id, { active: true });
          chrome.windows.update(tabs[0].windowId, { focused: true });
        } else {
          chrome.tabs.create({ url: chrome.runtime.getURL("contest/contest.html") });
        }
      });
    };
    
    timerInterval = setInterval(() => {
      const rem = (contest.startedAt + contest.durationMinutes * 60000) - Date.now();
      if (rem <= 0) {
        document.getElementById('contest-timer').innerText = "00:00:00";
        clearInterval(timerInterval);
      } else {
        const totalSec = Math.floor(rem / 1000);
        const h = Math.floor(totalSec / 3600);
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        document.getElementById('contest-timer').innerText = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      }
    }, 1000);
    return;
  }

  if (!session || session.status !== "in_progress") {
    content.innerHTML = `
      <div style="text-align: center; color: #666; padding: 20px 0;">
        No active session.<br><br>
        Navigate to a CF problem to start practicing.
      </div>
    `;
    return;
  }

  const attempt = session.attempts[session.attempts.length - 1];
  const isPhase1 = attempt.phase1EndedAt == null;
  const phaseStr = isPhase1 ? "PHASE 1" : "PHASE 2";
  const timerStart = isPhase1 ? attempt.phase1StartedAt : attempt.phase2StartedAt;
  
  content.innerHTML = `
    <div class="session-info">
      <h4>${session.problemName}</h4>
      <div style="font-size: 12px; color: #666;">
        Attempt #${attempt.attemptIndex + 1} &middot; ${session.mode === 'contest' ? 'Contest Mode' : 'Practice Mode'}
      </div>
    </div>
    
    <div style="text-align: center; font-weight: bold; margin-top: 12px;">${phaseStr}</div>
    <div class="timer" id="popup-timer">00:00:00</div>
    
    <div class="stats">
      <div>Phase 1 Time: ${window.Timer.formatTime(attempt.phase1Duration || (isPhase1 ? 0 : attempt.phase1EndedAt - attempt.phase1StartedAt))}</div>
      <div>SQI Est: —</div>
    </div>
  `;

  timerInterval = window.Timer.startDisplayTimer(timerStart, (str) => {
    document.getElementById('popup-timer').innerText = str;
  });
});
