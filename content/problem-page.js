// Content script for Codeforces problem pages

let currentSettings = null;
let currentSession = null;
let currentContest = null;
let timerInterval = null;
let contestTimerInterval = null;
let unlockTimerInterval = null;

function uuidv4() {
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c =>
    (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
  );
}

function getProblemDetails() {
  const url = window.location.href;
  const pathMatch = url.match(/\/problemset\/problem\/([0-9]+)\/([a-zA-Z0-9]+)/) ||
                    url.match(/\/contest\/([0-9]+)\/problem\/([a-zA-Z0-9]+)/) ||
                    url.match(/\/gym\/([0-9]+)\/problem\/([a-zA-Z0-9]+)/);
  if (!pathMatch) return null;

  const contestId = pathMatch[1];
  const problemIndex = pathMatch[2].toUpperCase();
  const problemId = contestId + problemIndex;

  const titleEl = document.querySelector('.problem-statement .title');
  const problemName = titleEl ? titleEl.innerText.replace(/^[a-zA-Z0-9]+\.\s*/, '') : problemId;

  // Rating and tags
  let problemRating = null;
  const tags = [];
  
  const sideboxes = document.querySelectorAll('.roundbox.sidebox');
  for (const box of sideboxes) {
    const title = box.querySelector('.caption.titled');
    if (title && title.innerText.includes('Problem tags')) {
      const tagElements = box.querySelectorAll('.tag-box');
      for (const tagEl of tagElements) {
        const text = tagEl.innerText.trim();
        if (text.startsWith('*')) {
          problemRating = parseInt(text.substring(1), 10);
        } else {
          tags.push(text);
        }
      }
    }
  }

  return { contestId, problemIndex, problemId, problemName, problemRating, tags, url };
}

async function init() {
  currentSettings = await new Promise(resolve => chrome.runtime.sendMessage({ type: "GET_SETTINGS" }, resolve));
  const activeSession = await window.Storage.getActiveSession();
  const activeContest = await window.Storage.getActiveContest();
  const details = getProblemDetails();
  if (!details) return;

  injectUI();

  if (activeContest && activeContest.status === "in_progress") {
    currentContest = activeContest;
  }

  if (activeSession && activeSession.status === "in_progress") {
    if (activeSession.problemId === details.problemId) {
      currentSession = activeSession;
      hideProblemElements();
      renderState();
    } else if (currentContest) {
      // It's a contest, so we don't show the conflict banner, we just show a banner to go back to the active contest tab.
      renderConflictBanner(activeSession, true);
    } else {
      renderConflictBanner(activeSession, false);
    }
  } else {
    renderNoSession(details);
  }

  // Listen for new submissions
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "NEW_SUBMISSIONS" && currentSession && currentSession.status === "in_progress") {
      for (const sub of msg.submissions) {
        const existing = currentSession.submissions.find(s => s.submissionId === sub.submissionId);
        if (!existing) {
          currentSession.submissions.push(sub);
        } else if (existing.verdict !== sub.verdict) {
          existing.verdict = sub.verdict;
        }
      }
      
      const hasAc = currentSession.submissions.some(s => s.verdict === "OK");
      if (hasAc) {
        completeSession("ac");
      } else {
        window.Storage.setActiveSession(currentSession);
        renderState();
      }
    } else if (msg.type === "POLL_ERROR" && currentSession && currentSession.status === "in_progress") {
      const el = document.querySelector('.cfp-submissions');
      if (el) el.innerHTML = `<b>Submissions:</b><div style="color:var(--cfp-danger);">Submission detection unavailable</div>`;
    }
  });

  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local') {
      const details = getProblemDetails();
      
      if (changes.active_contest) {
        const newContest = changes.active_contest.newValue;
        currentContest = newContest || null;
        if (newContest && newContest.status === "in_progress" && newContest.isPaused) {
          currentSession = null;
          hideProblemElements();
          renderPausedBanner();
          return;
        }
      }
      
      if (changes.active_session) {
        if (currentContest && currentContest.isPaused) return; // Wait for unpause
        
        const newSession = changes.active_session.newValue;
        if (!newSession) {
          if (currentSession && currentSession.status === "in_progress") {
            currentSession = null;
            showProblemElements();
            renderNoSession(details);
          }
          return;
        }

        if (newSession.status === "in_progress") {
          if (newSession.problemId === details.problemId) {
            currentSession = newSession;
            hideProblemElements();
            renderState();
          } else {
            currentSession = null;
            showProblemElements();
            renderConflictBanner(newSession, !!currentContest);
          }
        }
      }
    }
  });
}

function injectUI() {
  const problemStatement = document.querySelector('.problem-statement');
  if (!problemStatement) return;

  const container = document.createElement('div');
  container.id = 'cf-deep-practice-container';
  
  const isDark = document.body.classList.contains('dark') || document.documentElement.classList.contains('dark-theme');
  if (isDark) container.classList.add('cfp-dark');

  problemStatement.parentNode.insertBefore(container, problemStatement);
}

function hideProblemElements() {
  if (!currentSession) return;
  
  const isContest = currentSession.mode === "contest";
  const hideTags = isContest || (currentSettings.hideTags && !currentSession.hintUsed);
  const hideRating = isContest || currentSettings.hideRating;

  const sideboxes = document.querySelectorAll('.roundbox.sidebox');
  for (const box of sideboxes) {
    const title = box.querySelector('.caption.titled');
    if (title && title.innerText.includes('Problem tags')) {
      if (hideTags && hideRating) {
        box.classList.add('cfp-hidden');
      } else {
        const tagBoxes = box.querySelectorAll('.tag-box');
        for (const t of tagBoxes) {
          const text = t.innerText.trim();
          if (text.startsWith('*')) {
            if (hideRating) t.classList.add('cfp-hidden');
          } else {
            if (hideTags) t.classList.add('cfp-hidden');
          }
        }
      }
    }
  }

  // Hide editorial until session ends, and provide button in UI
  const links = document.querySelectorAll('.sidebar-menu a, .roundbox.sidebox a');
  for (const link of links) {
    if (link.innerText.toLowerCase().includes('editorial') || link.innerText.toLowerCase().includes('tutorial')) {
      link.classList.add('cfp-hidden');
    }
  }
  
  for (const box of sideboxes) {
    const title = box.querySelector('.caption.titled');
    if (title && title.innerText.includes('Contest materials')) {
      box.classList.add('cfp-hidden');
    }
  }
}

function showProblemElements() {
  const hiddens = document.querySelectorAll('.cfp-hidden');
  for (const el of hiddens) {
    el.classList.remove('cfp-hidden');
  }
}

function getContainer() {
  return document.getElementById('cf-deep-practice-container');
}

function clearTimers() {
  if (timerInterval) clearInterval(timerInterval);
  if (contestTimerInterval) clearInterval(contestTimerInterval);
  if (unlockTimerInterval) clearInterval(unlockTimerInterval);
}


function renderConflictBanner(otherSession, isContest) {
  const container = getContainer();
  if (isContest) {
    container.innerHTML = `
      <div class="cfp-banner" style="background:var(--cfp-surface); padding:16px; text-align:center;">
        <div style="color:var(--cfp-accent); margin-bottom:8px; font-weight:bold;">Contest in Progress</div>
        <div>Active problem: [${otherSession.problemName}]</div>
        <button class="cfp-btn cfp-btn-secondary" id="cfp-go-other" style="margin-top:8px;">Go to Active Problem</button>
      </div>
    `;
    document.getElementById('cfp-go-other').onclick = () => window.location.href = otherSession.url;
  } else {
    container.innerHTML = `
      <div class="cfp-banner">
        ⚠ You have an active session on [${otherSession.problemName}].
        <div>
          <button class="cfp-btn cfp-btn-secondary" id="cfp-go-other">Go to that problem</button>
          <button class="cfp-btn cfp-btn-danger" id="cfp-abandon-other">Abandon it and start here</button>
        </div>
      </div>
    `;
    document.getElementById('cfp-go-other').onclick = () => window.location.href = otherSession.url;
    document.getElementById('cfp-abandon-other').onclick = async () => {
      await window.Storage.abandonActiveSession();
      container.innerHTML = '';
      renderNoSession(getProblemDetails());
    };
  }
}

function renderNoSession(details) {
  const container = getContainer();
  container.innerHTML = `
    <div class="cfp-header" style="border-bottom: none; margin-bottom: 8px; padding-bottom: 0;">
      <h3>CF Deep Practice</h3>
    </div>
    <div class="cfp-row">
      <div>
        <select class="cfp-select" id="cfp-mode-select">
          <option value="practice">Practice Mode</option>
          <option value="contest">Contest Mode</option>
          <option value="learning">Learning Mode</option>
        </select>
        <span id="cfp-duration-container" style="display:none;">
          <input type="number" class="cfp-input" id="cfp-duration" value="${currentSettings.contestModeDefaultDuration}" style="width:60px" /> min
        </span>
      </div>
      <button class="cfp-btn" id="cfp-start-btn">Start Session</button>
    </div>
    <div id="cfp-revisit-notice" style="margin-top: 8px; font-weight: bold; color: var(--cfp-primary);"></div>
  `;

  const modeSelect = document.getElementById('cfp-mode-select');
  const durContainer = document.getElementById('cfp-duration-container');
  modeSelect.onchange = () => {
    durContainer.style.display = modeSelect.value === 'contest' ? 'inline' : 'none';
  };

  window.Storage.getRevisitQueue().then(queue => {
    if (queue.find(q => q.problemId === details.problemId)) {
      document.getElementById('cfp-revisit-notice').innerText = '⚑ This problem is in your revisit queue';
    }
  });

  document.getElementById('cfp-start-btn').onclick = async () => {
    const selectedMode = modeSelect.value;
    const isContest = selectedMode === 'contest';
    const isLearning = selectedMode === 'learning';
    const durationMin = parseInt(document.getElementById('cfp-duration').value, 10);
    
    let startSubmissionId = 0;
    if (currentSettings.cfHandle && window.CFApi) {
      const subs = await window.CFApi.getRecentSubmissions(currentSettings.cfHandle, 1);
      if (subs && subs.length > 0) {
        startSubmissionId = subs[0].id;
      }
    }

    // Spec 01: Determine refRatingAtStart
    let refRating = null;
    if (currentSettings.refRatingMode === "manual" && currentSettings.manualRefRating) {
      refRating = currentSettings.manualRefRating;
    } else if (currentSettings.cfHandle && window.CFApi) {
      try {
        const uInfo = await window.CFApi.getUserInfo(currentSettings.cfHandle);
        if (uInfo && uInfo.rating) {
          refRating = uInfo.rating;
        }
      } catch (_) {}
    }
    if (!refRating && currentSettings.manualRefRating) {
      refRating = currentSettings.manualRefRating;
    }
    if (!refRating && currentSettings.cpElo) {
      refRating = currentSettings.cpElo;
    }
    if (refRating != null) {
      refRating = Math.round(refRating / 100) * 100;
    }

    // Spec 01: Determine unseenAtStart and isRevisit
    const solvedCache = await window.Storage.getSolvedCache();
    const allPastSessions = await window.Storage.getSessions();
    const revisitQueue = await window.Storage.getRevisitQueue();

    const inSolvedCache = Boolean(solvedCache?.solvedIds?.includes(details.problemId));
    const inPastSessions = allPastSessions.some(s => s.problemId === details.problemId);
    const inRevisitQueue = revisitQueue.some(q => q.problemId === details.problemId);

    const unseenAtStart = !inSolvedCache && !inPastSessions && !inRevisitQueue;
    const isRevisit = inRevisitQueue || window.location.href.includes('revisit=true');
    
    currentSession = {
      sessionId: uuidv4(),
      problemId: details.problemId,
      problemName: details.problemName,
      problemRating: details.problemRating,
      problemTags: details.tags,
      contestId: details.contestId,
      problemIndex: details.problemIndex,
      url: details.url,
      mode: selectedMode,
      status: "in_progress",
      editorialOpened: false,
      editorialOpenedAt: null,
      hintUsed: false,
      hintUsedAt: null,
      startedAt: Date.now(),
      endedAt: null,
      refRatingAtStart: refRating,
      unseenAtStart,
      isRevisit,
      pausedIntervals: [],
      tags: details.tags || [],
      ideaNote: null,
      implementMs: null,
      debugMs: null,
      wrongLogicMs: null,
      nonOkCount: null,
      ceCount: null,
      firstSubmitAt: null,
      acAt: null,
      timingFlags: [],
      attempts: [{
        attemptIndex: 0,
        phase1StartedAt: Date.now(),
        phase1EndedAt: null,
        phase1Duration: null,
        phase1Correct: null,
        phase2StartedAt: null,
        phase2EndedAt: null,
        phase2Duration: null,
        editorialAvailableFromStart: isLearning,
        wasAbandoned: false
      }],
      submissions: [],
      sqi: null,
      startSubmissionId: startSubmissionId
    };
    
    if (isContest) {
      currentSession.contestDurationMs = durationMin * 60000;
    }

    await window.Storage.setActiveSession(currentSession);
    hideProblemElements();
    chrome.runtime.sendMessage({ type: "START_POLLING" });
    renderState();
  };
}

function renderState() {
  clearTimers();
  const attempt = currentSession.attempts[currentSession.attempts.length - 1];
  
  if (attempt.phase1EndedAt == null) {
    renderPhase1(attempt);
  } else {
    renderPhase2(attempt);
  }
}

function renderPhase1(attempt) {
  const container = getContainer();
  const modeStr = currentSession.mode === "practice" ? "Practice Mode" : (currentSession.mode === "contest" ? "Contest Mode" : "Learning Mode");
  
  container.innerHTML = `
    <div class="cfp-header">
      <div style="display:flex; align-items: baseline; gap: 12px;">
        <h3>CF Deep Practice</h3>
        <span style="font-size:12px; color:var(--cfp-text-muted);">Attempt #${attempt.attemptIndex + 1} · ${modeStr}</span>
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="cfp-btn cfp-btn-secondary" id="cfp-cancel-btn" style="padding: 4px 8px; font-size: 11px; color: #FFA500; border-color: #FFA500;" title="Emergency Cancel without penalty">⚠ Cancel</button>
        <button class="cfp-btn cfp-btn-secondary" id="cfp-check-sub" style="padding: 4px 8px; font-size: 11px;">Check Submissions</button>
        <button class="cfp-btn cfp-btn-secondary" id="cfp-end-btn" style="padding: 4px 8px; font-size: 11px; color: #FF4444; border-color: #FF4444;">✕ End</button>
      </div>
    </div>
    <div class="cfp-panel">
      <div style="display:flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 13px; font-weight:600; color:var(--cfp-text-muted);">PHASE 1: Think the Logic</div>
        <div class="cfp-timer" id="cfp-main-timer">⏱ 00:00:00</div>
      </div>
      ${currentSession.mode === "contest" ? `<div class="cfp-timer" style="color:var(--cfp-danger); font-size:14px;" id="cfp-contest-timer"></div>` : ''}
      
      <div style="margin-top: 4px;"><button class="cfp-btn" id="cfp-have-logic" style="width: 100%;">I have the logic →</button></div>
      
      ${(currentSession.mode === "practice" || currentSession.mode === "learning") ? `
        <div class="cfp-footer">
          ${currentSession.problemTags && currentSession.problemTags.length > 0 ? `
          <div>
            Stuck? 
            <button class="cfp-btn cfp-btn-secondary" id="cfp-hint-btn" ${currentSession.hintUsed ? 'disabled' : ''}>
              ${currentSession.hintUsed ? 'Tags revealed' : 'Show Tag Hint'}
            </button>
          </div>
          ` : ''}
          <div id="cfp-editorial-container"></div>
        </div>
      ` : ''}
    </div>
  `;

  attachCommonEvents();

  timerInterval = window.Timer.startDisplayTimer(attempt.phase1StartedAt, (str) => {
    document.getElementById('cfp-main-timer').innerText = '⏱ ' + str;
  });

  if (currentSession.mode === "contest") {
    let start = currentSession.startedAt;
    let dur = currentSession.contestDurationMs;
    
    if (currentContest) {
      start = currentContest.startedAt;
      dur = currentContest.durationMinutes * 60000;
    }

    if (dur) {
      contestTimerInterval = window.Timer.startCountdownTimer(start, dur, (str, expired) => {
        document.getElementById('cfp-contest-timer').innerText = 'Contest ends in: ' + str;
        if (expired && !currentContest) {
          completeSession("gave_up");
        }
      });
    }
  }

  document.getElementById('cfp-have-logic').onclick = async () => {
    attempt.phase1EndedAt = Date.now();
    attempt.phase1Duration = attempt.phase1EndedAt - attempt.phase1StartedAt;
    attempt.phase2StartedAt = Date.now();
    await window.Storage.setActiveSession(currentSession);
    renderState();
  };

  if (currentSession.mode === "practice" || currentSession.mode === "learning") {
    const hintBtn = document.getElementById('cfp-hint-btn');
    if (hintBtn && !currentSession.hintUsed) {
      hintBtn.onclick = async () => {
        currentSession.hintUsed = true;
        currentSession.hintUsedAt = Date.now();
        await window.Storage.setActiveSession(currentSession);
        
        const sideboxes = document.querySelectorAll('.roundbox.sidebox');
        for (const box of sideboxes) {
          const title = box.querySelector('.caption.titled');
          if (title && title.innerText.includes('Problem tags')) {
            box.classList.remove('cfp-hidden');
            const tags = box.querySelectorAll('.tag-box');
            for (const t of tags) {
              if (!t.innerText.trim().startsWith('*') || !currentSettings.hideRating) {
                t.classList.remove('cfp-hidden');
              }
            }
          }
        }
        
        hintBtn.innerText = 'Tags revealed';
        hintBtn.disabled = true;
      };
    }
    renderEditorialUnlock(attempt);
  }
}

function renderPhase2(attempt) {
  const container = getContainer();
  const modeStr = currentSession.mode === "practice" ? "Practice Mode" : (currentSession.mode === "contest" ? "Contest Mode" : "Learning Mode");
  const p1Time = window.Timer.formatTime(attempt.phase1Duration);
  
  let subsHtml = '';
  if (currentSession.submissions.length > 0) {
    subsHtml = currentSession.submissions.map(s => {
      const cls = s.verdict === "OK" ? "cfp-sub-ok" : "cfp-sub-err";
      const timeStr = window.Timer.formatTime(s.msFromSessionStart);
      return `<div><span class="${cls}">${s.verdict}</span> at ${timeStr}</div>`;
    }).join('');
  } else {
    subsHtml = '<div style="color:var(--cfp-text-muted);">auto-detecting...</div>';
  }

  if (!currentSettings.cfHandle) {
    subsHtml += `<div style="color:var(--cfp-danger); margin-top:4px;">Set your CF handle in settings to enable auto-detection.</div>`;
  }

  container.innerHTML = `
    <div class="cfp-header">
      <div style="display:flex; align-items: baseline; gap: 12px;">
        <h3>CF Deep Practice</h3>
        <span style="font-size:12px; color:var(--cfp-text-muted);">Attempt #${attempt.attemptIndex + 1} · ${modeStr}</span>
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="cfp-btn cfp-btn-secondary" id="cfp-cancel-btn" style="padding: 4px 8px; font-size: 11px; color: #FFA500; border-color: #FFA500;" title="Emergency Cancel without penalty">⚠ Cancel</button>
        <button class="cfp-btn cfp-btn-secondary" id="cfp-check-sub" style="padding: 4px 8px; font-size: 11px;">Check Submissions</button>
        <button class="cfp-btn cfp-btn-secondary" id="cfp-end-btn" style="padding: 4px 8px; font-size: 11px; color: #FF4444; border-color: #FF4444;">✕ End</button>
      </div>
    </div>
    <div class="cfp-panel">
      <div style="display:flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 13px; font-weight:600; color:var(--cfp-text-muted);">PHASE 2: Implement the Code</div>
        <div class="cfp-timer" style="font-size:15px;">P1: ${p1Time} | P2: <span id="cfp-main-timer">⏱ 00:00:00</span></div>
      </div>
      ${currentSession.mode === "contest" ? `<div class="cfp-timer" style="color:var(--cfp-danger); font-size:14px;" id="cfp-contest-timer"></div>` : ''}
      
      <div style="margin-top: 4px;"><button class="cfp-btn cfp-btn-secondary" id="cfp-wrong-logic" style="width: 100%; font-size: 12px;">✗ Logic was wrong — restart attempt</button></div>
      
      <div class="cfp-submissions">
        <b>Submissions:</b>
        ${subsHtml}
      </div>

      ${(currentSession.mode === "practice" || currentSession.mode === "learning") ? `
        <div class="cfp-footer">
          <div id="cfp-editorial-container"></div>
        </div>
      ` : ''}
    </div>
  `;

  attachCommonEvents();

  timerInterval = window.Timer.startDisplayTimer(attempt.phase2StartedAt, (str) => {
    document.getElementById('cfp-main-timer').innerText = '⏱ ' + str;
  });

  if (currentSession.mode === "contest") {
    let start = currentSession.startedAt;
    let dur = currentSession.contestDurationMs;
    
    if (currentContest) {
      start = currentContest.startedAt;
      dur = currentContest.durationMinutes * 60000;
    }

    if (dur) {
      contestTimerInterval = window.Timer.startCountdownTimer(start, dur, (str, expired) => {
        document.getElementById('cfp-contest-timer').innerText = 'Contest ends in: ' + str;
        if (expired && !currentContest) {
          completeSession("gave_up");
        }
      });
    }
  }

  document.getElementById('cfp-wrong-logic').onclick = async () => {
    attempt.phase1Correct = false;
    attempt.phase2EndedAt = Date.now();
    attempt.phase2Duration = attempt.phase2EndedAt - attempt.phase2StartedAt;
    attempt.wasAbandoned = false;

    currentSession.attempts.push({
      attemptIndex: attempt.attemptIndex + 1,
      phase1StartedAt: Date.now(),
      phase1EndedAt: null,
      phase1Duration: null,
      phase1Correct: null,
      phase2StartedAt: null,
      phase2EndedAt: null,
      phase2Duration: null,
      editorialAvailableFromStart: true,
      wasAbandoned: false
    });
    
    await window.Storage.setActiveSession(currentSession);
    renderState();
  };

  if (currentSession.mode === "practice" || currentSession.mode === "learning") {
    renderEditorialUnlock(attempt);
  }
}

function renderEditorialUnlock(attempt) {
  const container = document.getElementById('cfp-editorial-container');
  if (!container) return;

  if (currentSession.editorialOpened) {
    container.innerHTML = `<button class="cfp-btn cfp-btn-secondary" disabled>Editorial Opened</button>`;
    return;
  }

  let unlockTimeMs = 0;
  if (currentSettings.editorialUnlockMode === "timed") {
    unlockTimeMs = currentSettings.editorialUnlockMinutes * 60000;
  } else if (currentSettings.editorialUnlockMode === "scaled") {
    const rating = currentSession.problemRating || 800;
    unlockTimeMs = Math.min((rating / 100) * 60000, 3600000);
  }

  if (currentSettings.editorialUnlockMode === "manual" || attempt.editorialAvailableFromStart) {
    unlockTimeMs = 0;
  }

  if (unlockTimeMs === 0) {
    container.innerHTML = `<button class="cfp-btn cfp-btn-secondary" id="cfp-editorial-btn">Show Editorial</button>`;
    document.getElementById('cfp-editorial-btn').onclick = openEditorial;
  } else {
    unlockTimerInterval = window.Timer.startCountdownTimer(currentSession.startedAt, unlockTimeMs, (str, expired) => {
      if (expired) {
        container.innerHTML = `<button class="cfp-btn cfp-btn-secondary" id="cfp-editorial-btn">Show Editorial</button>`;
        document.getElementById('cfp-editorial-btn').onclick = openEditorial;
        clearInterval(unlockTimerInterval);
      } else {
        container.innerHTML = `[editorial unlock: available in ${str}]`;
      }
    });
  }
}

function renderPausedBanner() {
  const container = getContainer();
  container.innerHTML = `
    <div class="cfp-banner" style="background:var(--cfp-surface); padding:40px; text-align:center;">
      <div style="color:var(--cfp-accent); margin-bottom:16px; font-weight:bold; font-size: 24px;">CONTEST PAUSED</div>
      <div style="color:var(--cfp-text-muted); font-size: 16px;">The contest timer is currently paused. Resume it from the contest hub to continue.</div>
    </div>
  `;
}

async function openEditorial() {
  currentSession.editorialOpened = true;
  currentSession.editorialOpenedAt = Date.now() - currentSession.startedAt;
  await window.Storage.setActiveSession(currentSession);
  
  // Try to find the editorial link and open it, or just show elements
  showProblemElements();
  
  // Re-render to update button state
  renderState();
}

function attachCommonEvents() {
  const cancelBtn = document.getElementById('cfp-cancel-btn');
  if (cancelBtn) {
    cancelBtn.onclick = async () => {
      if (currentContest) {
        alert("You are in a contest. To abandon a contest problem, just ignore it or end the contest.");
        return;
      }
      const res = confirm("Emergency Cancel? This will delete the current session completely without any penalty. Use this if Codeforces is down, submissions are stuck in the queue indefinitely, or you started by mistake.");
      if (res) {
        clearTimers();
        chrome.runtime.sendMessage({ type: "STOP_POLLING" });
        await window.Storage.cancelActiveSession();
        currentSession = null;
        showProblemElements();
        renderNoSession(getProblemDetails());
      }
    };
  }

  document.getElementById('cfp-end-btn').onclick = () => {
    if (currentContest) {
      alert("Please end the contest from the Contest navigation window.");
      return;
    }
    const res = confirm("End session? Choose OK to Give Up, Cancel to resume.");
    if (res) {
      completeSession("gave_up");
    }
  };
  const checkSubBtn = document.getElementById('cfp-check-sub');
  if (checkSubBtn) {
    checkSubBtn.onclick = () => {
      const originalText = checkSubBtn.innerText;
      checkSubBtn.innerText = 'Checking...';
      checkSubBtn.disabled = true;
      chrome.runtime.sendMessage({ type: "FORCE_POLL" }, () => {
        setTimeout(() => {
          checkSubBtn.innerText = originalText;
          checkSubBtn.disabled = false;
        }, 1000);
      });
    };
  }
}

async function completeSession(status) {
  clearTimers();
  chrome.runtime.sendMessage({ type: "STOP_POLLING" });

  currentSession.status = status;
  currentSession.endedAt = Date.now();
  
  if (status === "ac") {
    const acSub = currentSession.submissions.find(s => s.verdict === "OK");
    if (acSub && acSub.time) {
      currentSession.endedAt = Math.min(currentSession.endedAt, acSub.time);
      const lastAttempt = currentSession.attempts[currentSession.attempts.length - 1];
      if (lastAttempt.phase2StartedAt != null) {
        currentSession.endedAt = Math.max(currentSession.endedAt, lastAttempt.phase2StartedAt);
      } else if (lastAttempt.phase1StartedAt != null) {
        currentSession.endedAt = Math.max(currentSession.endedAt, lastAttempt.phase1StartedAt);
      }
    }
  }
  
  const attempt = currentSession.attempts[currentSession.attempts.length - 1];
  if (attempt.phase1EndedAt == null) {
    attempt.phase1EndedAt = currentSession.endedAt;
    attempt.phase1Duration = attempt.phase1EndedAt - attempt.phase1StartedAt;
    attempt.wasAbandoned = (status !== "ac");
  } else if (attempt.phase2StartedAt != null && attempt.phase2EndedAt == null) {
    attempt.phase2EndedAt = currentSession.endedAt;
    attempt.phase2Duration = attempt.phase2EndedAt - attempt.phase2StartedAt;
    attempt.wasAbandoned = (status !== "ac");
    if (status === "ac") attempt.phase1Correct = true;
  }

  const allSessions = await window.Storage.getSessions();
  
  // Spec 02: Derive Think / Implement / Debug split
  if (window.Timing) {
    const timingRes = window.Timing.splitSession(currentSession, currentSession.submissions);
    currentSession.thinkMs = timingRes.thinkMs;
    currentSession.implementMs = timingRes.implementMs;
    currentSession.debugMs = timingRes.debugMs;
    currentSession.wrongLogicMs = timingRes.wrongLogicMs;
    currentSession.nonOkCount = timingRes.nonOkCount;
    currentSession.ceCount = timingRes.ceCount;
    currentSession.firstSubmitAt = timingRes.firstSubmitAt;
    currentSession.acAt = timingRes.acAt;
    currentSession.timingFlags = timingRes.timingFlags;
    currentSession.debugShare = timingRes.debugShare;
    currentSession.activeMs = timingRes.thinkMs + timingRes.implementMs + timingRes.debugMs + timingRes.wrongLogicMs;
  } else {
    currentSession.activeMs = currentSession.endedAt - currentSession.startedAt;
  }

  if (currentSession.mode === "learning") {
    currentSession.sqi = null;
    currentSession.speedConfidence = "none";
  } else {
    const sqiResult = window.computeSQI(currentSession, allSessions);
    currentSession.sqi = sqiResult.sqi;
    currentSession.speedConfidence = sqiResult.speedConfidence;
    currentSession.sqiComponents = sqiResult.components;

    if (!currentContest) {
      await window.Elo.processSessionElo(currentSession, allSessions);
    }
  }
  
  await window.Storage.saveSession(currentSession);
  
  if (status === "ac") {
    let upsolveDebt = await window.Storage.getUpsolveDebt();
    if (upsolveDebt.includes(currentSession.problemId)) {
      upsolveDebt = upsolveDebt.filter(id => id !== currentSession.problemId);
      await window.Storage.setUpsolveDebt(upsolveDebt);
    }
  }
  
  const latestContest = await window.Storage.getActiveContest();
  if (latestContest && latestContest.status === "in_progress") {
    currentContest = latestContest;
    const p = currentContest.problems.find(prob => prob.problemId === currentSession.problemId);
    if (p) {
      p.verdict = status;
      p.sqi = currentSession.sqi;
      p.sessionId = currentSession.sessionId;
      const now = Date.now();
      const openInterval = p.timerIntervals?.find(i => i.endedAt === null);
      if (openInterval) {
        openInterval.endedAt = now;
      }
      p.totalActiveTime = (p.timerIntervals || [])
        .filter(i => i.endedAt !== null)
        .reduce((sum, i) => sum + (i.endedAt - i.startedAt), 0);
    }
    await window.Storage.saveActiveContest(currentContest);
  }

  await window.Storage.clearActiveSession();

  // Spaced repetition logic (Spec 04)
  await processSpacedRepetition(currentSession);

  currentSettings = await window.Storage.getSettings();
  showProblemElements();
  renderComplete(currentSession);
  currentSession = null;
}

async function processSpacedRepetition(session) {
  let queue = await window.Storage.getRevisitQueue();
  const existingIndex = queue.findIndex(q => q.problemId === session.problemId);
  const isAc = session.status === "ac";

  if (isAc && (existingIndex !== -1 || session.isRevisit) && window.Revisit) {
    queue = window.Revisit.processRevisitAC(
      queue,
      session.problemId,
      session.sqi,
      session.mode === "learning",
      currentSettings.revisitIntervalDays
    );
    await window.Storage.setRevisitQueue(queue);
    chrome.runtime.sendMessage({ type: "UPDATE_BADGE" }).catch(() => {});
    return;
  }

  let shouldAdd = false;
  if (session.status === "ac" && session.editorialOpened) shouldAdd = true;
  if (session.status === "ac" && session.attempts.length >= 2) shouldAdd = true;
  if (session.status === "gave_up") shouldAdd = true;
  if (session.mode === "learning") shouldAdd = true;
  
  if (!shouldAdd) return;

  const now = Date.now();
  const intervals = currentSettings.revisitIntervalDays || [3, 7, 14];
  
  if (existingIndex !== -1) {
    const existing = queue[existingIndex];
    if (session.mode === "learning" || (session.sqi != null && existing.lastSQI != null && session.sqi < existing.lastSQI)) {
      existing.stepIndex = 0;
      existing.intervalIndex = 0;
      existing.dueAt = now + intervals[0] * 86400000;
      existing.nextRevisitDate = new Date(existing.dueAt).toISOString().split('T')[0];
    }
  } else {
    queue.push({
      problemId: session.problemId,
      problemName: session.problemName,
      sessionId: session.sessionId,
      lastSQI: session.sqi,
      originalSqi: session.sqi,
      stepIndex: 0,
      intervalIndex: 0,
      dueAt: now + intervals[0] * 86400000,
      nextRevisitDate: new Date(now + intervals[0] * 86400000).toISOString().split('T')[0],
      reason: session.mode === "learning" ? "Learning Mode" : (session.status === "gave_up" ? "Gave up" : (session.editorialOpened ? "Editorial opened" : "2+ logic attempts"))
    });
  }
  
  await window.Storage.setRevisitQueue(queue);
  chrome.runtime.sendMessage({ type: "UPDATE_BADGE" }).catch(() => {});
}

function renderComplete(session) {
  const container = getContainer();
  const title = session.status === "ac" ? "✓ Accepted!" : "Session ended";
  
  const totalTime = window.Timer.formatTime(session.endedAt - session.startedAt);
  const p1Time = window.Timer.formatTime(session.attempts.reduce((acc, a) => acc + (a.phase1Duration || 0), 0));
  const p2Time = window.Timer.formatTime(session.attempts.reduce((acc, a) => acc + (a.phase2Duration || 0), 0));
  
  const isPlacement = (currentSettings.totalSessions || 0) < 10;

  // Spec 02: Think / Implement / Debug breakdown
  const thinkMin = Math.round((session.thinkMs || 0) / 60000);
  const implMin = Math.round((session.implementMs || 0) / 60000);
  const debugMin = Math.round((session.debugMs || 0) / 60000);
  const wrongMin = Math.round((session.wrongLogicMs || 0) / 60000);
  const nonOk = session.nonOkCount != null ? session.nonOkCount : (session.submissions?.filter(s => s.verdict !== 'OK')?.length || 0);

  const timingBreakdownHtml = `
    <div style="font-size: 11px; color: var(--cfp-text-muted); background: var(--cfp-surface); padding: 6px 10px; border-radius: 4px; border: 1px solid var(--cfp-border); margin-top: 8px; font-family: var(--cfp-font-mono);">
      Think ${thinkMin} min | Implement ${implMin} | Debug ${debugMin} | Wrong logic ${wrongMin} | non-OK ${nonOk}
    </div>
  `;

  // Spec 01: Cold-zone summary
  let coldStatusHtml = '';
  if (window.Cold) {
    const cfg = currentSettings || window.Cold.DEFAULT_CONFIG;
    const isCz = window.Cold.isColdZone(session, cfg);
    if (isCz) {
      coldStatusHtml = `<div style="color: var(--cfp-success); font-weight: bold; font-size: 12px; margin-top: 6px;">★ Cold-zone: YES</div>`;
    } else {
      let reason = 'not eligible';
      if (session.status !== 'ac') reason = 'not solved';
      else if (session.isRevisit) reason = 'revisit solve';
      else if (!session.unseenAtStart) reason = 'seen before';
      else if (session.hintUsed) reason = 'tag hint used';
      else if (session.editorialOpened) reason = 'editorial opened';
      else if (session.activeMs && session.activeMs > (cfg.coldTimeCapMin || 45) * 60000) {
        reason = `${Math.round(session.activeMs / 60000)} min (> ${cfg.coldTimeCapMin || 45})`;
      } else if (session.problemRating != null && session.refRatingAtStart != null) {
        const baseRef = Math.round(session.refRatingAtStart / 100) * 100;
        const low = baseRef + (cfg.coldBandLow || 100);
        const high = baseRef + (cfg.coldBandHigh || 200);
        if (session.problemRating < low) {
          reason = `rating ${session.problemRating} below band [${low}, ${high}]`;
        } else if (session.problemRating > high) {
          reason = `rating ${session.problemRating} above band [${low}, ${high}]`;
        }
      } else if (session.problemRating == null) {
        reason = 'unrated';
      }
      coldStatusHtml = `<div style="color: var(--cfp-text-muted); font-size: 12px; margin-top: 6px;">Cold-zone: <span style="color:#FFA500;">NO (${reason})</span></div>`;
    }
  }

  // Spec 01: ideaNote prompt
  const showIdeaNote = session.status === 'ac' && (session.mode === 'practice' || session.mode === 'contest');
  const ideaNoteHtml = showIdeaNote ? `
    <div id="cfp-idea-note-container" style="margin-top: 8px; padding: 8px; background: var(--cfp-surface); border: 1px solid var(--cfp-border); border-radius: 6px;">
      <div style="font-size: 11px; color: var(--cfp-text-muted); margin-bottom: 4px;">One sentence: what was the key idea? (Optional)</div>
      <input type="text" id="cfp-idea-note-input" value="${session.ideaNote || ''}" placeholder="e.g. Invariant on sum modulo 2 allows greedy matching" style="width: 100%; box-sizing: border-box; padding: 6px; font-size: 12px; background: rgba(0,0,0,0.2); border: 1px solid var(--cfp-border); color: var(--cfp-text); border-radius: 4px;">
      <button class="cfp-btn cfp-btn-secondary" id="cfp-save-note-btn" style="margin-top: 6px; padding: 4px 8px; font-size: 11px; width: 100%;">${session.ideaNote ? 'Update Note' : 'Save Note'}</button>
      <div id="cfp-note-status" style="font-size: 10px; margin-top: 2px;"></div>
    </div>
  ` : '';

  let eloWidgetHTML = '';
  if (isPlacement) {
    eloWidgetHTML = `
      <div class="cfp-elo-result" id="cfp-elo-result" style="margin-top: 12px; padding: 12px; background: var(--cfp-surface); border: 1px solid var(--cfp-border); border-radius: 8px;">
        <div class="cfp-elo-result__row" style="display: flex; justify-content: center; align-items: center;">
          <span class="cfp-elo-result__label" style="font-size: 14px; font-family: var(--cfp-font-mono); font-weight: 700; letter-spacing: 0.1em; color: var(--cfp-text-muted); margin-right: 8px;">PLACING</span>
          <span class="cfp-elo-result__to" style="color: var(--cfp-text); font-weight: bold; font-size: 16px;">???</span>
        </div>
        <div class="cfp-elo-result__breakdown" style="text-align: center; font-size: 11px; color: var(--cfp-text-muted); margin-top: 8px;">
          Placement match completed. Keep going to reveal your rank.
        </div>
      </div>
    `;
  } else if (session.eloDelta !== undefined) {
    const oldRank = window.Elo.getRank(session.eloBeforeSession);
    const newRank = window.Elo.getRank(session.eloAfterSession);
    const rankUpHtml = newRank.name !== oldRank.name && session.eloDelta > 0 
      ? `<div style="text-align: center; font-weight: bold; margin-bottom: 8px; color: ${newRank.color}">▲ RANK UP → ${newRank.name.toUpperCase()}</div>` 
      : '';
    const deltaColor = session.eloDelta > 0 ? 'var(--cfp-success)' : (session.eloDelta < 0 ? 'var(--cfp-danger)' : 'var(--cfp-text-muted)');
    const deltaSign = session.eloDelta > 0 ? '+' : '';
    
    const expectedPct = Math.round((session.expectedScore || 0) * 100);
    const actualPct = Math.round((session.actualScore || 0) * 100);

    eloWidgetHTML = `
      <div class="cfp-elo-result" id="cfp-elo-result" style="margin-top: 12px; padding: 12px; background: var(--cfp-surface); border: 1px solid var(--cfp-border); border-radius: 8px;">
        ${rankUpHtml}
        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 16px; font-weight: bold; font-family: var(--cfp-font-mono);">
          <span style="color: var(--cfp-text-muted); font-size: 12px; letter-spacing: 1px;">ELO</span>
          <span style="color: var(--cfp-text);">${session.eloBeforeSession}</span>
          <span style="color: var(--cfp-text-muted);">→</span>
          <span style="color: ${newRank.color || 'var(--cfp-text)'}; text-shadow: 0 0 8px ${newRank.color || '#fff'}40;">${session.eloAfterSession}</span>
          <span style="color: ${deltaColor}; background: rgba(255,255,255,0.05); padding: 2px 6px; border-radius: 4px; font-size: 14px;">${deltaSign}${session.eloDelta}</span>
        </div>
        <div style="text-align: center; font-size: 11px; color: var(--cfp-text-muted); margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--cfp-border);">
          Expected Win: <span style="color:var(--cfp-text); font-weight:bold;">${expectedPct}%</span> &nbsp;|&nbsp; 
          Match Perf: <span style="color:var(--cfp-text); font-weight:bold;">${actualPct}%</span>
        </div>
      </div>
    `;
  }

  let sqiBreakdownHTML = '';
  if (session.sqiComponents) {
    const sC = session.sqiComponents;
    const toPct = (val) => Math.round(val * 100) + '%';
    sqiBreakdownHTML = `
      <div style="font-size: 11px; margin-top: 6px; display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 8px; background: var(--cfp-surface); border: 1px solid var(--cfp-border); border-radius: 6px;">
        <div style="color: var(--cfp-text-muted);">Speed: <span style="color:var(--cfp-text); float:right; font-weight:bold;">${toPct(sC.speedScore)}</span></div>
        <div style="color: var(--cfp-text-muted);">Logic: <span style="color:var(--cfp-text); float:right; font-weight:bold;">${toPct(sC.logicScore)}</span></div>
        <div style="color: var(--cfp-text-muted);">Impl: <span style="color:var(--cfp-text); float:right; font-weight:bold;">${toPct(sC.implScore)}</span></div>
        <div style="color: var(--cfp-text-muted);">Indep: <span style="color:var(--cfp-text); float:right; font-weight:bold;">${toPct(sC.independenceScore)}</span></div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="cfp-header" style="border-bottom: none; margin-bottom: 8px; padding-bottom: 0;">
      <h3 style="color:${session.status === 'ac' ? 'var(--cfp-success)' : 'inherit'};">${title}</h3>
    </div>
    <div class="cfp-panel">
      <table style="width: 250px; text-align: left; margin-bottom: 8px;">
        <tr><td>Total time:</td><td>${totalTime}</td></tr>
        <tr><td>Phase 1 / 2:</td><td>${p1Time} / ${p2Time}</td></tr>
        <tr><td>Attempts:</td><td>${session.attempts.length}</td></tr>
        <tr><td>Hints used:</td><td>${session.hintUsed ? 'Yes' : 'None'}</td></tr>
      </table>
      ${timingBreakdownHtml}
      ${coldStatusHtml}
      <div style="padding: 8px 0; border-top: 1px solid var(--cfp-border); margin-top: 8px;">
        <div style="display: flex; justify-content: space-between; align-items: baseline;">
          <span style="color: var(--cfp-text-muted);">SQI Score:</span>
          <span style="font-weight:bold; font-size:1.4em; color: var(--cfp-text);">${session.sqi !== null ? session.sqi : 'N/A'} ${session.speedConfidence && session.speedConfidence === 'low' ? '<span style="font-size:0.4em; color:var(--cfp-text-muted); font-weight:normal;">(low conf.)</span>' : ''}</span>
        </div>
        ${sqiBreakdownHTML}
      </div>
      ${eloWidgetHTML}
      ${ideaNoteHtml}
      <div class="cfp-row" style="margin-top:16px; gap: 8px;">
        <button class="cfp-btn" id="cfp-view-dashboard" style="flex:1;">Dashboard</button>
        <button class="cfp-btn cfp-btn-secondary" id="cfp-dismiss" style="flex:1;">Dismiss</button>
      </div>
    </div>
  `;

  if (showIdeaNote) {
    const noteInput = document.getElementById('cfp-idea-note-input');
    const noteBtn = document.getElementById('cfp-save-note-btn');
    if (noteBtn && noteInput) {
      noteBtn.onclick = async () => {
        const note = noteInput.value.trim();
        if (note.length > 0 && note.length < 10) {
          document.getElementById('cfp-note-status').innerText = 'Please write at least 10 characters.';
          document.getElementById('cfp-note-status').style.color = '#FFA500';
          return;
        }
        session.ideaNote = note;
        await window.Storage.saveSession(session);
        noteBtn.disabled = true;
        noteBtn.innerText = 'Note Saved';
        document.getElementById('cfp-note-status').innerText = '✓ Saved';
        document.getElementById('cfp-note-status').style.color = 'var(--cfp-success)';
      };
    }
  }

  document.getElementById('cfp-view-dashboard').onclick = () => {
    chrome.runtime.sendMessage({ type: "OPEN_DASHBOARD", sessionId: session.sessionId });
  };
  document.getElementById('cfp-dismiss').onclick = () => {
    container.remove();
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
