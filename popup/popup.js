let timerInterval = null;

document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('btn-dashboard').onclick = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard/dashboard.html") });
  };
  document.getElementById('btn-settings').onclick = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard/dashboard.html") });
  };

  // Spec 01 & 04: Render Cold Zone metric, Revisits & Debts
  const settings = await window.Storage.getSettings();
  const allSessions = await window.Storage.getSessions();
  const queue = await window.Storage.getRevisitQueue();
  const upsolveDebt = await window.Storage.getUpsolveDebt();

  if (window.Cold) {
    const weekStart = window.Cold.getWeekStartMs(Date.now());
    const czCount = window.Cold.weeklyCZ(allSessions, settings, weekStart);
    const target = settings.coldWeeklyTarget || 4;
    document.getElementById('cz-week-val').innerText = `${czCount} / ${target}`;
  }

  if (window.Revisit) {
    const badgeState = window.Revisit.computeBadgeState(queue);
    const now = Date.now();
    let dueCount = 0;
    let overdueCount = 0;
    const dueItems = [];

    for (const item of queue) {
      const st = window.Revisit.getItemStatus(item, now);
      if (st.status === "due" || st.status === "late" || st.status === "overdue") {
        dueCount++;
        if (st.status === "overdue") overdueCount++;
        dueItems.push({ item, st });
      }
    }

    const summaryText = dueCount > 0 
      ? `${dueCount} due${overdueCount > 0 ? ` (${overdueCount} overdue)` : ''}`
      : `0 due`;
    document.getElementById('revisit-summary-text').innerText = summaryText;

    // Render table
    const tbody = document.getElementById('revisit-list-tbody');
    tbody.innerHTML = '';
    const intervals = settings.revisitIntervalDays || [3, 7, 14];

    if (dueItems.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 6px; color:#7C878E;">No revisits currently due.</td></tr>`;
    } else {
      dueItems.forEach(({ item, st }) => {
        const tr = document.createElement('tr');
        tr.style.borderBottom = '1px solid rgba(255,255,255,0.05)';
        const step = item.stepIndex != null ? item.stepIndex : (item.intervalIndex || 0);
        const stepLabel = `+${intervals[step] || 3}d`;
        const dueStr = st.lateDays === 0 ? 'today' : `${st.lateDays}d ago`;

        tr.innerHTML = `
          <td style="padding: 4px 2px; font-weight: bold;">${item.problemId}</td>
          <td style="padding: 4px 2px; color: #7C878E;">${stepLabel}</td>
          <td style="padding: 4px 2px;">${dueStr}</td>
          <td style="padding: 4px 2px; color: ${st.status === 'overdue' ? '#EF4444' : (st.status === 'late' ? '#FF8C00' : 'inherit')}">${st.lateDays}</td>
          <td style="padding: 4px 2px;"><button class="btn-resolve-cold" data-pid="${item.problemId}" style="background: #00FFC2; color: #0F1923; border: none; padding: 2px 6px; font-size: 10px; font-weight: bold; border-radius: 3px; cursor: pointer;">Cold re-solve</button></td>
        `;
        tbody.appendChild(tr);
      });

      document.querySelectorAll('.btn-resolve-cold').forEach(btn => {
        btn.onclick = () => {
          const pid = btn.getAttribute('data-pid');
          const m = pid.match(/^(\d+)([A-Za-z0-9]+)$/);
          if (m) {
            const url = `https://codeforces.com/contest/${m[1]}/problem/${m[2]}?revisit=true`;
            chrome.tabs.create({ url });
          } else {
            chrome.tabs.create({ url: `https://codeforces.com/problemset/problem/${pid}?revisit=true` });
          }
        };
      });
    }

    const toggleBtn = document.getElementById('btn-toggle-revisits');
    const container = document.getElementById('revisit-list-container');
    toggleBtn.onclick = () => {
      const isHidden = container.style.display === 'none';
      container.style.display = isHidden ? 'block' : 'none';
      toggleBtn.innerText = isHidden ? 'Close list' : 'Open list';
    };
  }

  // Combined debt line
  const debtsEl = document.getElementById('popup-debts-val');
  if (debtsEl) {
    const upsolvesCount = (upsolveDebt || []).length;
    if (upsolvesCount > 0) {
      debtsEl.innerText = `Debts: ${upsolvesCount} upsolve${upsolvesCount > 1 ? 's' : ''}`;
    }
  }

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
