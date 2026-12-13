let allSessions = [];
let allSettings = {};
let allQueue = [];
let allContests = [];
let allContestLedger = {};

let currentSortColumn = 'startedAt';
let currentSortDesc = true;

function calculateMedian(arr) {
  if (!arr || !Array.isArray(arr) || arr.length === 0) return 0;
  const sorted = [...arr].filter(x => typeof x === 'number' && !isNaN(x)).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 !== 0) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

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
  await loadData();
  setupTabs();
  setupSettings();
  try { renderOverview(); } catch (err) { console.error("renderOverview error:", err); }
  try { renderProblemsTable(); } catch (err) { console.error("renderProblemsTable error:", err); }
  try { renderCharts(); } catch (err) { console.error("renderCharts error:", err); }
  try { renderRevisitQueue(); } catch (err) { console.error("renderRevisitQueue error:", err); }
  try { renderContestsTable(); } catch (err) { console.error("renderContestsTable error:", err); }
  try { renderLedgerSection(); } catch (err) { console.error("renderLedgerSection error:", err); }
  setupFindMatchButton();
  setupContestCreation();
  await checkUpsolveDebt();
  await checkActiveContestBanner();

  const urlParams = new URLSearchParams(window.location.search);
  const highlightId = urlParams.get('highlight');
  if (highlightId) {
    document.querySelector('.tab-btn[data-tab="problems"]').click();
    setTimeout(() => {
      const row = document.getElementById(`row-${highlightId}`);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.classList.add('highlight-row');
      }
    }, 100);
  }
});

async function loadData() {
  await repairContestsAndElo();
  allSessions = await window.Storage.getSessions();
  allSettings = await window.Storage.getSettings();
  allQueue = await window.Storage.getRevisitQueue();
  allContests = await window.Storage.getAllContests();
  allContestLedger = await window.Storage.getContestLedger();

  // Recovery logic for lost settings due to the overwrite bug
  if (allSessions.length > 0 && (!allSettings.totalSessions || allSettings.totalSessions === 0)) {
    const validSessions = allSessions.filter(s => s.status === 'ac' || s.status === 'abandoned' || s.status === 'gave_up');
    allSettings.totalSessions = validSessions.length;
    
    const lastSession = validSessions.length > 0 ? validSessions.reduce((latest, s) => s.startedAt > latest.startedAt ? s : latest, validSessions[0]) : null;
    
    if (lastSession && lastSession.eloAfterSession) {
      allSettings.cpElo = lastSession.eloAfterSession;
    } else {
      allSettings.cpElo = 1500;
    }

    let currentStreak = 0;
    let lastDate = null;
    const sorted = [...validSessions].sort((a,b) => a.startedAt - b.startedAt);
    sorted.forEach(s => {
       const sessionDate = new Date(s.startedAt).toISOString().split('T')[0];
       const qualifies = s.actualScore >= 0.75;
       if (!qualifies) {
         currentStreak = 0;
       } else {
         if (lastDate === sessionDate) {
            // same day, streak unchanged
         } else if (lastDate === null) {
            currentStreak = 1;
            lastDate = sessionDate;
         } else {
            const lastD = new Date(lastDate);
            const currD = new Date(sessionDate);
            const diffDays = Math.floor((currD - lastD) / 86400000);
            if (diffDays === 1) {
              currentStreak += 1;
              lastDate = sessionDate;
            } else if (diffDays > 1) {
              currentStreak = 1;
              lastDate = sessionDate;
            }
         }
       }
    });

    if (lastDate) {
       const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
       const today = new Date().toISOString().split('T')[0];
       if (lastDate !== today && lastDate !== yesterday) {
          currentStreak = 0;
       }
    }
    
    allSettings.eloStreak = currentStreak;
    allSettings.eloStreakLastDate = lastDate;

    await window.Storage.saveSettings(allSettings);
  }
}

async function checkUpsolveDebt() {
  const upsolveDebt = await window.Storage.getUpsolveDebt();
  const debtBanner = document.getElementById('upsolve-debt-banner');
  const debtCount = document.getElementById('debt-count');
  
  if (upsolveDebt.length > 3) {
    document.getElementById('header-find-match').disabled = true;
    document.getElementById('btn-generate-contest').disabled = true;
    if (debtBanner) {
      debtBanner.style.display = "block";
      if (debtCount) debtCount.innerText = upsolveDebt.length;
    }
  } else {
    document.getElementById('header-find-match').disabled = false;
    document.getElementById('btn-generate-contest').disabled = false;
    if (debtBanner) debtBanner.style.display = "none";
  }
}

async function checkActiveContestBanner() {
  const activeContest = await window.Storage.getActiveContest();
  const banner = document.getElementById('active-contest-banner');
  const info = document.getElementById('active-contest-banner-info');
  const btnResume = document.getElementById('btn-banner-resume-contest');
  const btnDiscard = document.getElementById('btn-banner-discard-contest');

  if (!banner) return;

  if (activeContest && activeContest.status === "in_progress") {
    banner.style.display = "flex";
    const solved = (activeContest.problems || []).filter(p => p.verdict === "ac").length;
    const total = (activeContest.problems || []).length;
    const paused = activeContest.isPaused ? " (PAUSED)" : "";
    if (info) {
      info.innerText = `Problems: ${solved}/${total} solved${paused} • Duration: ${activeContest.durationMinutes}m`;
    }

    if (btnResume) {
      btnResume.onclick = () => {
        window.open('../contest/contest.html', '_blank');
      };
    }

    if (btnDiscard) {
      btnDiscard.onclick = async () => {
        const confirmed = confirm(
          "Discard this contest?\n\nThis will terminate the contest immediately with NO Elo penalty and NO upsolve debt. Any sessions created for this contest will be cleared."
        );
        if (!confirmed) return;

        chrome.runtime.sendMessage({ type: "CLEAR_CONTEST_ALARM" });

        const activeSession = await window.Storage.getActiveSession();
        if (activeSession && (activeSession.mode === "contest" || (activeContest.problems || []).some(p => p.sessionId === activeSession.sessionId))) {
          await window.Storage.clearActiveSession();
        }

        const contestProblemIds = new Set((activeContest.problems || []).map(p => p.problemId));
        const contestSessionIds = new Set((activeContest.problems || []).map(p => p.sessionId).filter(Boolean));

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

        banner.style.display = "none";
        await loadData();
        renderOverview();
        renderContestsTable();
        renderProblemsTable();
        await checkUpsolveDebt();
        await checkActiveContestBanner();
        alert("Contest discarded with no penalties.");
      };
    }
  } else {
    banner.style.display = "none";
  }
}

function setupTabs() {
  const btns = document.querySelectorAll('.tab-btn');
  btns.forEach(btn => {
    btn.onclick = () => {
      btns.forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    };
  });
}

function setupSettings() {
  const modal = document.getElementById('settings-modal');
  const btn = document.getElementById('settings-btn');
  const cancelBtn = document.getElementById('set-cancel');
  const saveBtn = document.getElementById('set-save');
  
  btn.onclick = () => {
    document.getElementById('set-handle').value = allSettings.cfHandle || '';
    document.getElementById('set-edit-mode').value = allSettings.editorialUnlockMode || 'scaled';
    document.getElementById('set-edit-min').value = allSettings.editorialUnlockMinutes || 30;
    document.getElementById('set-hide-tags').checked = allSettings.hideTags !== false;
    document.getElementById('set-hide-rating').checked = !!allSettings.hideRating;
    document.getElementById('set-poll').value = allSettings.apiPollIntervalSeconds || 30;
    document.getElementById('set-revisit').value = (allSettings.revisitIntervalDays || [3,7,14]).join(',');
    document.getElementById('set-contest').value = allSettings.contestModeDefaultDuration || 120;
    
    // Spec 01 settings
    if (document.getElementById('set-cold-low')) {
      document.getElementById('set-cold-low').value = allSettings.coldBandLowOffset ?? 100;
      document.getElementById('set-cold-high').value = allSettings.coldBandHighOffset ?? 200;
      document.getElementById('set-cold-cap').value = allSettings.coldTimeCapMs ? Math.round(allSettings.coldTimeCapMs / 60000) : 45;
      document.getElementById('set-cold-target').value = allSettings.coldTargetPerWeek ?? 4;
      document.getElementById('set-ref-mode').value = allSettings.ratingRefMode || 'cf';
      document.getElementById('set-manual-ref').value = allSettings.manualRefRating || '';
      document.getElementById('group-manual-ref').style.display = (allSettings.ratingRefMode === 'manual') ? 'block' : 'none';
    }

    document.getElementById('group-edit-min').style.display = document.getElementById('set-edit-mode').value === 'timed' ? 'block' : 'none';
    modal.classList.add('active');
  };

  document.getElementById('set-edit-mode').onchange = (e) => {
    document.getElementById('group-edit-min').style.display = e.target.value === 'timed' ? 'block' : 'none';
  };

  const setRefMode = document.getElementById('set-ref-mode');
  if (setRefMode) {
    setRefMode.onchange = (e) => {
      const groupManualRef = document.getElementById('group-manual-ref');
      if (groupManualRef) {
        groupManualRef.style.display = e.target.value === 'manual' ? 'block' : 'none';
      }
    };
  }

  cancelBtn.onclick = () => modal.classList.remove('active');

  saveBtn.onclick = async () => {
    const vals = document.getElementById('set-revisit').value.split(',').map(v => parseInt(v.trim())).filter(v => !isNaN(v) && v > 0);
    
    allSettings = {
      ...allSettings, // Preserve existing settings (crucial for cpElo, streak, totalSessions)
      cfHandle: document.getElementById('set-handle').value.trim(),
      editorialUnlockMode: document.getElementById('set-edit-mode').value,
      editorialUnlockMinutes: parseInt(document.getElementById('set-edit-min').value) || 30,
      hideTags: document.getElementById('set-hide-tags').checked,
      hideRating: document.getElementById('set-hide-rating').checked,
      apiPollIntervalSeconds: Math.max(15, Math.min(120, parseInt(document.getElementById('set-poll').value) || 30)),
      revisitIntervalDays: vals.length > 0 ? vals : [3, 7, 14],
      contestModeDefaultDuration: Math.max(30, parseInt(document.getElementById('set-contest').value) || 120),
      coldBandLowOffset: parseInt(document.getElementById('set-cold-low')?.value) || 100,
      coldBandHighOffset: parseInt(document.getElementById('set-cold-high')?.value) || 200,
      coldTimeCapMs: (parseInt(document.getElementById('set-cold-cap')?.value) || 45) * 60000,
      coldTargetPerWeek: parseInt(document.getElementById('set-cold-target')?.value) || 4,
      ratingRefMode: document.getElementById('set-ref-mode')?.value || 'cf',
      manualRefRating: parseInt(document.getElementById('set-manual-ref')?.value) || null
    };
    
    await window.Storage.saveSettings(allSettings);
    modal.classList.remove('active');
    renderOverview();
  };

  const syncBtn = document.getElementById('btn-sync-history');
  if (syncBtn) {
    syncBtn.onclick = () => {
      const handle = document.getElementById('set-handle').value.trim();
      if (!handle) {
        alert("Enter a CF handle first.");
        return;
      }
      syncBtn.disabled = true;
      document.getElementById('sync-status').innerText = "Syncing...";
      chrome.runtime.sendMessage({ type: "FETCH_FULL_HISTORY", handle: handle }, (res) => {
        syncBtn.disabled = false;
        if (res.success) {
          document.getElementById('sync-status').innerText = "Synced successfully!";
        } else {
          document.getElementById('sync-status').innerText = "Sync failed.";
          alert(res.error || "Sync failed");
        }
      });
    };
  }

  const exportBtn = document.getElementById('btn-export-data');
  if (exportBtn) {
    exportBtn.onclick = () => {
      exportBtn.disabled = true;
      document.getElementById('import-export-status').innerText = "Exporting...";
      chrome.storage.local.get(null, (data) => {
        const json = JSON.stringify(data, null, 2);
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "cf-deep-practice-backup.json";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        exportBtn.disabled = false;
        document.getElementById('import-export-status').innerText = "Exported successfully!";
        setTimeout(() => { document.getElementById('import-export-status').innerText = ""; }, 3000);
      });
    };
  }

  const importInput = document.getElementById('import-file-input');
  const importBtn = document.getElementById('btn-import-data');
  if (importBtn && importInput) {
    importBtn.onclick = () => {
      importInput.click();
    };
  }

  if (importInput) {
    importInput.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      document.getElementById('import-export-status').innerText = "Importing...";
      reader.onload = (ev) => {
        try {
          const data = JSON.parse(ev.target.result);
          chrome.storage.local.clear(() => {
            chrome.storage.local.set(data, () => {
              document.getElementById('import-export-status').innerText = "Imported successfully! Reloading...";
              setTimeout(() => { window.location.reload(); }, 1500);
            });
          });
        } catch (err) {
          document.getElementById('import-export-status').innerText = "Invalid JSON file.";
          console.error(err);
        }
        importInput.value = "";
      };
      reader.readAsText(file);
    };
  }
}

const RANK_EMBLEMS = {
  Iron: `<svg viewBox="0 0 100 100"><polygon points="50,10 90,90 10,90" fill="none" stroke="#8B8B8B" stroke-width="4"/><polygon points="50,30 75,80 25,80" fill="#8B8B8B" opacity="0.3"/></svg>`,
  Bronze: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="38" fill="none" stroke="#CD7F32" stroke-width="4"/><polygon points="50,20 62,44 88,44 67,60 75,84 50,68 25,84 33,60 12,44 38,44" fill="#CD7F32" opacity="0.6"/></svg>`,
  Silver: `<svg viewBox="0 0 100 100"><polygon points="50,8 93,35 93,65 50,92 7,65 7,35" fill="none" stroke="#C0C0C0" stroke-width="4"/><polygon points="50,22 81,40 81,60 50,78 19,60 19,40" fill="#C0C0C0" opacity="0.3"/></svg>`,
  Gold: `<svg viewBox="0 0 100 100"><polygon points="50,8 93,35 93,65 50,92 7,65 7,35" fill="none" stroke="#FFD700" stroke-width="4"/><polygon points="50,22 81,40 81,60 50,78 19,60 19,40" fill="none" stroke="#FFD700" stroke-width="2" opacity="0.6"/><circle cx="50" cy="50" r="12" fill="#FFD700" opacity="0.8"/></svg>`,
  Platinum: `<svg viewBox="0 0 100 100"><polygon points="50,5 95,27.5 95,72.5 50,95 5,72.5 5,27.5" fill="none" stroke="#4ECDC4" stroke-width="3"/><polygon points="50,18 85,35 85,65 50,82 15,65 15,35" fill="none" stroke="#4ECDC4" stroke-width="2" opacity="0.5"/><polygon points="50,31 74,43 74,57 50,69 26,57 26,43" fill="#4ECDC4" opacity="0.4"/></svg>`,
  Diamond: `<svg viewBox="0 0 100 100"><polygon points="50,5 95,50 50,95 5,50" fill="none" stroke="#A855F7" stroke-width="4"/><polygon points="50,20 80,50 50,80 20,50" fill="none" stroke="#A855F7" stroke-width="2" opacity="0.6"/><polygon points="50,35 65,50 50,65 35,50" fill="#A855F7" opacity="0.7"/><line x1="50" y1="5" x2="50" y2="95" stroke="#A855F7" stroke-width="1" opacity="0.3"/><line x1="5" y1="50" x2="95" y2="50" stroke="#A855F7" stroke-width="1" opacity="0.3"/></svg>`,
  Ascendant: `<svg viewBox="0 0 100 100"><polygon points="50,5 95,50 50,95 5,50" fill="none" stroke="#22C55E" stroke-width="3"/><polygon points="50,5 95,50 50,95 5,50" fill="none" stroke="#22C55E" stroke-width="1" transform="rotate(45 50 50)" opacity="0.5"/><circle cx="50" cy="50" r="15" fill="#22C55E" opacity="0.6"/><circle cx="50" cy="50" r="6" fill="#22C55E"/></svg>`,
  Immortal: `<svg viewBox="0 0 100 100"><polygon points="50,5 95,50 50,95 5,50" fill="none" stroke="#EF4444" stroke-width="3"/><polygon points="50,5 95,50 50,95 5,50" fill="none" stroke="#EF4444" stroke-width="1" transform="rotate(45 50 50)" opacity="0.7"/><polygon points="50,20 80,50 50,80 20,50" fill="#EF4444" opacity="0.3"/><circle cx="50" cy="50" r="10" fill="#EF4444"/><circle cx="50" cy="50" r="4" fill="#FF8888"/></svg>`,
  Radiant: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="none" stroke="#FFD700" stroke-width="3"/><circle cx="50" cy="50" r="20" fill="none" stroke="#FFD700" stroke-width="1.5" opacity="0.7"/><circle cx="50" cy="50" r="10" fill="#FFD700" opacity="0.9"/><g stroke="#FFD700" stroke-width="2" opacity="0.8"><line x1="50" y1="5" x2="50" y2="15"/><line x1="50" y1="85" x2="50" y2="95"/><line x1="5" y1="50" x2="15" y2="50"/><line x1="85" y1="50" x2="95" y2="50"/><line x1="15" y1="15" x2="22" y2="22"/><line x1="78" y1="78" x2="85" y2="85"/><line x1="85" y1="15" x2="78" y2="22"/><line x1="15" y1="85" x2="22" y2="78"/></g><animateTransform attributeName="transform" attributeType="XML" type="rotate" from="0 50 50" to="360 50 50" dur="8s" repeatCount="indefinite"/></svg>`
};

function applyRankTheme(elo) {
  const rank = window.Elo.getRank(elo);
  document.documentElement.style.setProperty('--rank-color', rank.color);
  document.documentElement.style.setProperty('--rank-glow', rank.glow);
  document.querySelector('.rank-card__tier-name').textContent = rank.name.toUpperCase();
  document.querySelector('.rank-card__emblem').innerHTML = RANK_EMBLEMS[rank.name];
}

function animateEloChange(fromElo, toElo, duration = 1200) {
  const el = document.getElementById('elo-display');
  const start = performance.now();
  const diff = toElo - fromElo;

  function tick(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(fromElo + diff * eased);
    if (progress < 1) requestAnimationFrame(tick);
    else el.textContent = toElo;
  }
  requestAnimationFrame(tick);
}

function renderOverview() {
  const elo = allSettings.cpElo || 1500;
  const sessionsCount = allSettings.totalSessions || 0;
  const streak = allSettings.eloStreak || 0;
  
  const isPlacement = sessionsCount < 10;

  if (isPlacement) {
    document.documentElement.style.setProperty('--rank-color', '#4A5568');
    document.documentElement.style.setProperty('--rank-glow', '#2d3748');
    document.querySelector('.rank-card__tier-name').textContent = 'UNRANKED';
    document.querySelector('.rank-card__emblem').innerHTML = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="none" stroke="#4A5568" stroke-width="4" stroke-dasharray="10 10"/></svg>`;
    document.getElementById('elo-display').textContent = '???';
    document.getElementById('rank-progress').style.width = '0%';
    document.getElementById('rank-curr-label').innerText = 'UNRANKED';
    document.getElementById('rank-next-label').innerText = 'TBD';
  } else {
    applyRankTheme(elo);
    animateEloChange(1500, elo, 1000);
    
    const rankProgress = window.Elo.getRankProgress(elo);
    document.getElementById('rank-progress').style.width = rankProgress + '%';
    const currentRank = window.Elo.getRank(elo);
    const nextRankIndex = window.Elo.RANKS.findIndex(r => r.name === currentRank.name) + 1;
    const nextRank = window.Elo.RANKS[nextRankIndex] || currentRank;
    
    document.getElementById('rank-curr-label').innerText = currentRank.name.toUpperCase() + ' ' + currentRank.minElo;
    if (currentRank.name === 'Radiant') {
      document.getElementById('rank-next-label').innerText = 'RADIANT';
    } else {
      document.getElementById('rank-next-label').innerText = nextRank.name.toUpperCase() + ' ' + (currentRank.maxElo + 1);
    }
  }

  // Stat Row
  document.getElementById('stat-elo').innerText = isPlacement ? '---' : elo;
  document.getElementById('stat-sessions').innerText = sessionsCount;
  
  const acSessions = allSessions.filter(s => s.status === 'ac' && s.mode !== 'learning');
  const winSessions = acSessions.filter(s => s.actualScore >= 0.75);
  const winRate = acSessions.length ? Math.round((winSessions.length / acSessions.length) * 100) : 0;
  document.getElementById('stat-winrate').innerHTML = winRate + '<small>%</small>';
  
  document.getElementById('stat-streak').innerText = streak;
  
  const avgSqi = acSessions.length ? acSessions.reduce((acc, s) => acc + (s.sqi || 0), 0) / acSessions.length : 0;
  document.getElementById('stat-avgsqi').innerText = avgSqi.toFixed(1);

  // Spec 02: Median Debug Share of last 20 ACs
  try {
    const last20AC = acSessions.slice(-20);
    let medianDebug = 0;
    if (last20AC.length > 0) {
      const shares = last20AC.map(s => {
        if (s.debugShare != null) return s.debugShare;
        if (window.Timing) return window.Timing.splitSession(s).debugShare;
        return 0;
      });
      medianDebug = calculateMedian(shares);
    }
    const debugEl = document.getElementById('stat-debug-share');
    const debugSubEl = document.getElementById('stat-debug-sub');
    const cardDebug = document.getElementById('card-debug-share');
    if (debugEl) {
      const pct = Math.round(medianDebug * 100);
      debugEl.innerHTML = `${pct}<small>%</small>`;
      if (debugSubEl) {
        debugSubEl.innerText = `${last20AC.length} ACs analyzed`;
      }
      if (cardDebug) {
        if (pct > 35) {
          cardDebug.style.borderColor = 'rgba(255, 70, 85, 0.6)';
          debugEl.style.color = 'var(--val-red)';
          if (debugSubEl) debugSubEl.innerText = `${last20AC.length} ACs (Warning: > 35%)`;
        } else {
          cardDebug.style.borderColor = '';
          debugEl.style.color = '';
        }
      }
    }
  } catch (err) {
    console.error("Error computing debug share:", err);
  }

  // Spec 01: Cold Zone Card
  try {
    const coldCfg = {
      coldBandLow: allSettings.coldBandLowOffset ?? 100,
      coldBandHigh: allSettings.coldBandHighOffset ?? 200,
      coldTimeCapMin: (allSettings.coldTimeCapMs ? Math.round(allSettings.coldTimeCapMs / 60000) : 45),
      coldWeeklyTarget: allSettings.coldTargetPerWeek ?? 4,
      refRatingMode: allSettings.ratingRefMode || "cf",
      manualRefRating: allSettings.manualRefRating || null
    };

    const nowMs = Date.now();
    const currWeekStart = window.Cold ? window.Cold.getWeekStartMs(nowMs) : (nowMs - 7 * 86400000);
    const currWeekEnd = currWeekStart + 7 * 24 * 3600 * 1000;
    const currWeekSessions = allSessions.filter(s => s && s.endedAt != null && s.endedAt >= currWeekStart && s.endedAt < currWeekEnd);

    const czThisWeek = window.Cold ? window.Cold.weeklyCZ(allSessions, coldCfg, currWeekStart) : 0;
    const czTarget = coldCfg.coldWeeklyTarget || 4;

    const czWeekNumberEl = document.getElementById('cz-week-number');
    if (czWeekNumberEl) {
      czWeekNumberEl.innerText = `${czThisWeek} / ${czTarget}`;
    }

    const bucketCounts = {
      cz: 0,
      cold_slow: 0,
      aided_in_band: 0,
      below_band: 0,
      above_band: 0,
      not_solved: 0
    };

    if (window.Cold) {
      currWeekSessions.forEach(s => {
        const b = window.Cold.bucket(s, coldCfg);
        if (bucketCounts[b] != null) {
          bucketCounts[b]++;
        }
      });
    }

    if (document.getElementById('bucket-cz')) document.getElementById('bucket-cz').innerText = bucketCounts.cz;
    if (document.getElementById('bucket-cold-slow')) document.getElementById('bucket-cold-slow').innerText = bucketCounts.cold_slow;
    if (document.getElementById('bucket-aided')) document.getElementById('bucket-aided').innerText = bucketCounts.aided_in_band;
    if (document.getElementById('bucket-below')) document.getElementById('bucket-below').innerText = bucketCounts.below_band;
    if (document.getElementById('bucket-above')) document.getElementById('bucket-above').innerText = bucketCounts.above_band;
    if (document.getElementById('bucket-unsolved')) document.getElementById('bucket-unsolved').innerText = bucketCounts.not_solved;

    renderColdZone8WeekChart(coldCfg);
  } catch (err) {
    console.error("Error computing cold zone:", err);
  }

  // Placement Badge
  if (sessionsCount < 10) {
    let badge = document.querySelector('.rank-card__placement-badge');
    if (!badge) {
      badge = document.createElement('div');
      badge.className = 'rank-card__placement-badge';
      document.querySelector('.rank-card').appendChild(badge);
    }
    badge.innerText = `PLACEMENT — ${sessionsCount} / 10`;
  } else {
    const badge = document.querySelector('.rank-card__placement-badge');
    if (badge) badge.remove();
  }

  // Match Feed
  const feed = document.getElementById('matches-feed');
  feed.innerHTML = '';
  const lastSessions = [...allSessions].sort((a,b) => b.startedAt - a.startedAt).slice(0, 8);
  
  if (lastSessions.length === 0) {
    feed.innerHTML = `<div style="text-align:center; padding: 40px 20px; color: var(--text-muted); font-size:12px; font-family:var(--font-mono);">No recent matches. Complete practice sessions or contests to see your match history here.</div>`;
  }

  lastSessions.forEach(s => {
    const sessionGlobalIndex = allSessions.findIndex(as => as.sessionId === s.sessionId);
    const isPlacementSession = sessionGlobalIndex < 10;

    let entryClass = 'match-entry--draw';
    let deltaStr = '-';
    let deltaClass = '';
    let gradeHtml = `<div class="match-entry__grade grade--B" style="font-size:10px;">PLAC</div>`;

    if (!isPlacementSession) {
      if (s.eloDelta > 0) entryClass = 'match-entry--win';
      if (s.eloDelta < 0) entryClass = 'match-entry--loss';
      
      let gradeObj = window.SQI.getSQIGrade(s.sqi || 0);
      gradeHtml = `<div class="match-entry__grade grade--${gradeObj.grade}">${gradeObj.grade}</div>`;
      
      deltaStr = (s.eloDelta >= 0 ? '+' : '') + (s.eloDelta || 0);
      deltaClass = s.eloDelta >= 0 ? 'delta--positive' : 'delta--negative';
    }
    const timeAgo = Math.floor((Date.now() - s.startedAt) / 3600000);
    const timeStr = timeAgo < 24 ? `${timeAgo}h ago` : `${Math.floor(timeAgo/24)}d ago`;

    feed.innerHTML += `
      <div class="match-entry ${entryClass}">
        <div class="match-entry__problem">
          <span class="match-entry__name">${s.problemName || 'Problem'}</span>
          <span class="match-entry__rating">${s.problemRating || 'Unrated'}</span>
        </div>
        ${gradeHtml}
        <div class="match-entry__delta ${deltaClass}">${deltaStr}</div>
        <div class="match-entry__elo-after">${isPlacementSession ? '---' : (s.eloAfterSession || '-')}</div>
        <div class="match-entry__time">${timeStr}</div>
      </div>
    `;
  });

  renderEloTrendChart(allSessions);
}

function renderColdZone8WeekChart(coldCfg) {
  const canvas = document.getElementById('chart-cz-weeks');
  if (!canvas || !window.Cold || !window.Chart) return;
  const ctx = canvas.getContext('2d');
  
  if (window.czChartInstance) {
    window.czChartInstance.destroy();
  }
  
  const nowMs = Date.now();
  const currentWeekStart = window.Cold.getWeekStartMs(nowMs);
  const weekLabels = [];
  const weekCounts = [];
  
  for (let i = 7; i >= 0; i--) {
    const wStart = currentWeekStart - (i * 7 * 24 * 3600 * 1000);
    const d = new Date(wStart);
    weekLabels.push(`${d.getMonth() + 1}/${d.getDate()}`);
    weekCounts.push(window.Cold.weeklyCZ(allSessions, coldCfg, wStart));
  }
  
  const target = coldCfg.coldWeeklyTarget || 4;
  
  window.czChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: weekLabels,
      datasets: [
        {
          label: 'CZ Solves',
          data: weekCounts,
          backgroundColor: weekCounts.map(c => c >= target ? '#00D4FF' : 'rgba(0, 212, 255, 0.4)'),
          borderColor: '#00D4FF',
          borderWidth: 1,
          borderRadius: 4
        },
        {
          label: 'Weekly Target',
          data: new Array(8).fill(target),
          type: 'line',
          borderColor: '#FFD700',
          borderWidth: 2,
          borderDash: [5, 5],
          pointRadius: 0,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: 'top', labels: { boxWidth: 12, font: { size: 10 } } }
      },
      scales: {
        y: {
          beginAtZero: true,
          suggestedMax: Math.max(target + 2, ...weekCounts) + 1,
          ticks: { stepSize: 1 }
        }
      }
    }
  });
}

function renderEloTrendChart(sessions) {
  const ctx = document.getElementById('elo-trend-chart').getContext('2d');
  
  if (window.eloChartInstance) {
    window.eloChartInstance.destroy();
  }

  const validSessions = sessions
    .filter(s => s.eloAfterSession != null)
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(10);

  const labels = validSessions.map(s => new Date(s.startedAt).toLocaleDateString());
  const data = validSessions.map(s => s.eloAfterSession);

  const rankBands = window.Elo.RANKS.slice(0, -1).map(rank => ({
    type: 'box',
    yMin: rank.minElo,
    yMax: rank.maxElo,
    backgroundColor: rank.color + '08',
    borderWidth: 0,
    label: {
      content: rank.name,
      display: true,
      color: rank.color + '60',
      font: { family: 'JetBrains Mono', size: 9 }
    }
  }));

  window.eloChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data,
        borderColor: '#00D4FF',
        backgroundColor: 'rgba(0, 212, 255, 0.05)',
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 6,
        pointBackgroundColor: '#00D4FF',
        tension: 0.3,
        fill: true
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        annotation: { annotations: rankBands },
        tooltip: {
          backgroundColor: '#162038',
          borderColor: '#00D4FF',
          borderWidth: 1,
          titleFont: { family: 'JetBrains Mono' },
          bodyFont:  { family: 'Inter' },
          callbacks: {
            title: items => items[0].label,
            label: item => `Elo: ${item.raw}`
          }
        }
      },
      scales: {
        x: {
          grid: { color: '#162038' },
          ticks: { color: '#94A3B8', font: { family: 'JetBrains Mono', size: 10 }, maxTicksLimit: 8, autoSkip: true }
        },
        y: {
          grid: { color: '#162038' },
          ticks: { color: '#94A3B8', font: { family: 'JetBrains Mono', size: 10 } },
          min: 800
        }
      }
    }
  });
}

function renderProblemsTable() {
  const tbody = document.querySelector('#problems-table tbody');
  const filterTag = document.getElementById('filter-tag').value.toLowerCase();
  const filterMode = document.getElementById('filter-mode').value;
  const filterStatus = document.getElementById('filter-status').value;
  
  let filtered = allSessions.filter(s => {
    if (filterMode && s.mode !== filterMode) return false;
    if (filterStatus && s.status !== filterStatus) return false;
    if (filterTag && !s.problemTags.some(t => t.toLowerCase().includes(filterTag))) return false;
    return true;
  });

  filtered.sort((a, b) => {
    let valA = a[currentSortColumn];
    let valB = b[currentSortColumn];
    if (currentSortColumn === 'problemName') {
      valA = a.problemName; valB = b.problemName;
    } else if (currentSortColumn === 'totalTime') {
      valA = a.endedAt && a.startedAt ? a.endedAt - a.startedAt : 0;
      valB = b.endedAt && b.startedAt ? b.endedAt - b.startedAt : 0;
    } else if (currentSortColumn === 'sqi') {
      valA = a.sqi !== null ? a.sqi : -1;
      valB = b.sqi !== null ? b.sqi : -1;
    }
    if (valA < valB) return currentSortDesc ? 1 : -1;
    if (valA > valB) return currentSortDesc ? -1 : 1;
    return 0;
  });

  tbody.innerHTML = '';
  filtered.forEach(s => {
    const tr = document.createElement('tr');
    tr.id = `row-${s.sessionId}`;
    
    const d = new Date(s.startedAt);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const totalTime = window.Timer.formatTime(s.endedAt ? s.endedAt - s.startedAt : 0);
    const p1Time = window.Timer.formatTime(s.attempts.reduce((acc, a) => acc + (a.phase1Duration||0), 0));
    const p2Time = window.Timer.formatTime(s.attempts.reduce((acc, a) => acc + (a.phase2Duration||0), 0));
    const waCount = s.submissions ? s.submissions.filter(sub => sub.verdict !== 'OK').length : 0;
    
    // Spec 01 & Spec 02 Badges
    const coldCfg = {
      coldBandLow: allSettings.coldBandLowOffset ?? 100,
      coldBandHigh: allSettings.coldBandHighOffset ?? 200,
      coldTimeCapMin: (allSettings.coldTimeCapMs ? Math.round(allSettings.coldTimeCapMs / 60000) : 45),
      coldWeeklyTarget: allSettings.coldTargetPerWeek ?? 4,
      refRatingMode: allSettings.ratingRefMode || "cf",
      manualRefRating: allSettings.manualRefRating || null
    };
    let extraBadges = '';
    if (window.Cold && window.Cold.isColdZone(s, coldCfg)) {
      extraBadges += `<span class="badge" style="background:rgba(0, 255, 194, 0.15); color:var(--cyan); border:1px solid rgba(0, 255, 194, 0.4); margin-left:4px; font-size:10px;">COLD-ZONE</span>`;
    }
    const debugShare = s.debugShare != null ? s.debugShare : (window.Timing ? window.Timing.splitSession(s).debugShare : 0);
    if (debugShare > 0.50 && s.status === 'ac') {
      extraBadges += `<span class="badge" style="background:rgba(255, 136, 0, 0.15); color:#ffaa00; border:1px solid rgba(255, 136, 0, 0.4); margin-left:4px; font-size:10px;">DEBUG-HEAVY</span>`;
    }

    tr.innerHTML = `
      <td><a href="${s.url}" target="_blank" style="text-decoration:none; color:var(--primary); font-weight:bold;">${s.problemName}</a> <span style="color:var(--text-muted); font-size:0.85em;">*${s.problemRating||'N/A'}</span>${extraBadges}</td>
      <td>${dateStr}</td>
      <td><span class="badge ${s.mode}">${s.mode}</span></td>
      <td>${s.attempts.length}</td>
      <td>${totalTime}</td>
      <td style="font-size:0.9em;">${p1Time} / ${p2Time}</td>
      <td>${waCount}</td>
      <td>${s.hintUsed ? '✓' : '—'}</td>
      <td>${s.editorialOpened ? '✓' : '—'}</td>
      <td style="font-weight:bold;">${s.sqi !== null ? s.sqi : '—'}</td>
      <td><span class="badge ${s.status}">${s.status.replace('_', ' ')}</span></td>
      <td><button class="btn delete-btn" style="padding: 4px 10px; font-size: 14px; background: var(--val-red);" data-delete-id="${s.sessionId}">Delete</button></td>
    `;
    tbody.appendChild(tr);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding: 40px; color: var(--text-muted);">No sessions found matching filters.</td></tr>`;
  }

  document.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', () => window.deleteSession(btn.getAttribute('data-delete-id')));
  });
}

document.querySelectorAll('#problems-table th[data-sort]').forEach(th => {
  th.onclick = () => {
    if (currentSortColumn === th.dataset.sort) {
      currentSortDesc = !currentSortDesc;
    } else {
      currentSortColumn = th.dataset.sort;
      currentSortDesc = true;
    }
    renderProblemsTable();
  };
});
['filter-tag', 'filter-mode', 'filter-status'].forEach(id => {
  document.getElementById(id).onchange = renderProblemsTable;
  document.getElementById(id).onkeyup = renderProblemsTable;
});

document.getElementById('btn-calc-median').addEventListener('click', () => {
  const ratingInput = document.getElementById('median-time-input').value;
  const rating = parseInt(ratingInput, 10);
  const resultDiv = document.getElementById('median-time-result');
  const confDiv = document.getElementById('median-time-conf');
  
  if (isNaN(rating) || rating <= 0) {
    resultDiv.innerText = "--:--:--";
    confDiv.innerText = "Invalid rating";
    return;
  }
  
  const { baseline, confidence } = window.SQI.getPersonalBaseline(allSessions, rating);
  
  if (baseline === null) {
    resultDiv.innerText = "Not enough data";
    confDiv.innerText = "Complete more problems with SQI > 60";
  } else {
    resultDiv.innerText = window.Timer.formatTime(baseline);
    confDiv.innerText = "Confidence: " + confidence.toUpperCase();
  }
});

function renderCharts() {
  if (window.Chart) {
    Chart.defaults.color = '#7C878E';
    Chart.defaults.font.family = "'JetBrains Mono', monospace";
    if (Chart.defaults.scale) {
      Chart.defaults.scale.grid.color = 'rgba(236, 232, 225, 0.05)';
    }
  }

  const acSessions = allSessions.filter(s => s.status === 'ac' && s.mode !== 'learning').sort((a, b) => a.startedAt - b.startedAt);
  if (acSessions.length === 0) {
    document.querySelectorAll('.chart-container canvas').forEach(c => {
      const ctx = c.getContext('2d');
      ctx.font = '16px Arial';
      ctx.fillStyle = '#999';
      ctx.fillText('No data available', 10, 50);
    });
    return;
  }

  // Chart 1: SQI Trend
  const chart1Canvas = document.getElementById('chart-sqi');
  if (acSessions.length < 3) {
    const ctx = chart1Canvas.getContext('2d');
    ctx.font = '16px Arial'; ctx.fillStyle = '#999';
    ctx.fillText('No data available (requires 3+ AC sessions)', 10, 50);
  } else {
    let sqiData = acSessions.map(s => s.sqi);
    let rollingAvg = sqiData.map((val, i, arr) => {
      const start = Math.max(0, i - 6);
      const windowData = arr.slice(start, i + 1);
      return windowData.reduce((a, b) => a + b) / windowData.length;
    });
    let dates = acSessions.map(s => {
      const d = new Date(s.startedAt);
      return `${d.getMonth()+1}/${d.getDate()}`;
    });

    // Limit to the most recent 50 sessions to prevent the graph from overcrowding
    if (sqiData.length > 50) {
      sqiData = sqiData.slice(-50);
      rollingAvg = rollingAvg.slice(-50);
      dates = dates.slice(-50);
    }

    new Chart(chart1Canvas, {
      type: 'line',
      data: {
        labels: dates,
        datasets: [
          {
            label: 'Session SQI',
            data: sqiData,
            borderColor: 'rgba(0, 151, 230, 0.3)',
            backgroundColor: 'transparent',
            tension: 0.3,
            fill: false,
            pointRadius: 4
          },
          {
            label: '7-Session Avg',
            data: rollingAvg,
            borderColor: '#0097e6',
            backgroundColor: 'rgba(0, 151, 230, 0.1)',
            tension: 0.4,
            fill: true,
            pointRadius: 0,
            borderWidth: 3
          }
        ]
      },
      options: { scales: { y: { min: 0, max: 100 } } }
    });
  }

  // Chart 2: Time per Rating
  const tierData = {};
  acSessions.forEach(s => {
    if (!s.problemRating) return;
    const tier = Math.floor(s.problemRating / 100) * 100;
    if (!tierData[tier]) tierData[tier] = { p1: [], p2: [] };
    const p1 = s.attempts.reduce((acc, a) => acc + (a.phase1Duration||0), 0) / 60000;
    const p2 = s.attempts.reduce((acc, a) => acc + (a.phase2Duration||0), 0) / 60000;
    tierData[tier].p1.push(p1);
    tierData[tier].p2.push(p2);
  });
  const tiers = Object.keys(tierData).sort((a, b) => a - b).filter(t => tierData[t].p1.length >= 2);
  new Chart(document.getElementById('chart-rating'), {
    type: 'bar',
    data: {
      labels: tiers.map(t => t.toString()),
      datasets: [
        { label: 'Phase 1 (min)', data: tiers.map(t => tierData[t].p1.reduce((a,b)=>a+b)/tierData[t].p1.length), backgroundColor: '#3498db' },
        { label: 'Phase 2 (min)', data: tiers.map(t => tierData[t].p2.reduce((a,b)=>a+b)/tierData[t].p2.length), backgroundColor: '#2ecc71' }
      ]
    },
    options: { scales: { x: { stacked: true }, y: { stacked: true } } }
  });

  // Chart 3: Tag Matrix (Table)
  const tagStats = {};
  allSessions.filter(s => s.status === 'ac' && s.mode !== 'learning').forEach(s => {
    s.problemTags.forEach(tag => {
      if (!tagStats[tag]) tagStats[tag] = { solves: 0, sqiSum: 0, timeSum: 0, editCount: 0 };
      tagStats[tag].solves++;
      tagStats[tag].sqiSum += s.sqi;
      tagStats[tag].timeSum += (s.endedAt - s.startedAt);
      if (s.editorialOpened) tagStats[tag].editCount++;
    });
  });
  
  let tagsArr = Object.keys(tagStats).filter(t => tagStats[t].solves >= 3).map(t => {
    const stats = tagStats[t];
    return {
      tag: t,
      avgSqi: stats.sqiSum / stats.solves,
      avgTime: stats.timeSum / stats.solves,
      editRate: (stats.editCount / stats.solves) * 100,
      solves: stats.solves
    };
  }).sort((a, b) => a.avgSqi - b.avgSqi);

  const overallAvgSqi = acSessions.reduce((acc, s) => acc + s.sqi, 0) / acSessions.length;
  const tTbody = document.querySelector('#tags-table tbody');
  tagsArr.forEach(t => {
    const tr = document.createElement('tr');
    if (t.avgSqi < overallAvgSqi) tr.style.backgroundColor = 'rgba(255, 70, 85, 0.1)';
    tr.innerHTML = `
      <td style="font-weight:bold;">${t.tag}</td>
      <td style="color:${t.avgSqi < overallAvgSqi ? 'var(--danger)' : 'inherit'};">${t.avgSqi.toFixed(1)}</td>
      <td>${window.Timer.formatTime(t.avgTime)}</td>
      <td>${t.editRate.toFixed(1)}%</td>
      <td>${t.solves}</td>
    `;
    tTbody.appendChild(tr);
  });
  if (tagsArr.length === 0) {
    tTbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">Not enough data (requires 3+ solves per tag)</td></tr>`;
  }

  // Chart 4: Think / Implement / Debug / Wrong Logic Split (Medians per rating tier)
  const phaseCanvas = document.getElementById('chart-phase');
  if (phaseCanvas) {
    const tierMap = {};
    acSessions.forEach(s => {
      if (!s.problemRating) return;
      const tier = Math.floor(s.problemRating / 100) * 100;
      if (!tierMap[tier]) {
        tierMap[tier] = { think: [], implement: [], debug: [], wrongLogic: [] };
      }
      const split = window.Timing ? window.Timing.splitSession(s) : { think: 0, implement: 0, debug: 0, wrongLogic: 0 };
      tierMap[tier].think.push(split.think / 60000);
      tierMap[tier].implement.push(split.implement / 60000);
      tierMap[tier].debug.push(split.debug / 60000);
      tierMap[tier].wrongLogic.push(split.wrongLogic / 60000);
    });

    const phaseTiers = Object.keys(tierMap).sort((a, b) => Number(a) - Number(b));
    if (phaseTiers.length === 0) {
      const ctx = phaseCanvas.getContext('2d');
      ctx.font = '14px Arial'; ctx.fillStyle = '#999';
      ctx.fillText('No data available', 10, 50);
    } else {
      const medThink = phaseTiers.map(t => calculateMedian(tierMap[t].think));
      const medImpl = phaseTiers.map(t => calculateMedian(tierMap[t].implement));
      const medDebug = phaseTiers.map(t => calculateMedian(tierMap[t].debug));
      const medWrong = phaseTiers.map(t => calculateMedian(tierMap[t].wrongLogic));

      new Chart(phaseCanvas, {
        type: 'bar',
        data: {
          labels: phaseTiers.map(t => String(t)),
          datasets: [
            { label: 'Think (min)', data: medThink, backgroundColor: '#3498db' },
            { label: 'Implement (min)', data: medImpl, backgroundColor: '#2ecc71' },
            { label: 'Debug (min)', data: medDebug, backgroundColor: '#f39c12' },
            { label: 'Wrong Logic (min)', data: medWrong, backgroundColor: '#e74c3c' }
          ]
        },
        options: {
          responsive: true,
          scales: {
            x: { stacked: true, title: { display: true, text: 'Rating Tier' } },
            y: { stacked: true, title: { display: true, text: 'Median Minutes' } }
          }
        }
      });
    }
  }

  // Spec 02: Top 5 Tags by Median Debug Share
  const topDebugTbody = document.querySelector('#top-debug-tags-table tbody');
  if (topDebugTbody) {
    topDebugTbody.innerHTML = '';
    const tagDebugMap = {};
    acSessions.forEach(s => {
      const split = window.Timing ? window.Timing.splitSession(s) : { debugShare: 0 };
      const share = s.debugShare != null ? s.debugShare : split.debugShare;
      (s.problemTags || []).forEach(t => {
        if (!tagDebugMap[t]) tagDebugMap[t] = [];
        tagDebugMap[t].push(share);
      });
    });

    const tagDebugList = Object.keys(tagDebugMap)
      .filter(t => tagDebugMap[t].length >= 2)
      .map(t => {
        const med = calculateMedian(tagDebugMap[t]);
        return { tag: t, medianDebug: med, count: tagDebugMap[t].length };
      })
      .sort((a, b) => b.medianDebug - a.medianDebug)
      .slice(0, 5);

    if (tagDebugList.length === 0) {
      topDebugTbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">Not enough data (requires >= 2 solves per tag)</td></tr>`;
    } else {
      tagDebugList.forEach(item => {
        const tr = document.createElement('tr');
        const pct = (item.medianDebug * 100).toFixed(1);
        tr.innerHTML = `
          <td style="font-weight:bold;">${item.tag}</td>
          <td style="color:${item.medianDebug > 0.35 ? 'var(--val-red)' : 'inherit'}; font-weight:bold;">${pct}%</td>
          <td>${item.count}</td>
        `;
        topDebugTbody.appendChild(tr);
      });
    }
  }

  // Chart 5: WA Distribution
  const waCounts = acSessions.map(s => s.submissions.filter(sub => sub.verdict !== 'OK').length);
  const waHist = {};
  for(let i=0; i<=10; i++) waHist[i] = 0;
  waCounts.forEach(c => {
    if (c >= 10) waHist[10]++;
    else waHist[c]++;
  });
  new Chart(document.getElementById('chart-wa'), {
    type: 'bar',
    data: {
      labels: ['0','1','2','3','4','5','6','7','8','9','10+'],
      datasets: [{ label: 'Sessions', data: Object.values(waHist), backgroundColor: '#f1c40f' }]
    }
  });

  // Spec 01: Tag Mastery Levels Table
  const masteryTbody = document.querySelector('#tag-mastery-table tbody');
  if (masteryTbody && window.Cold) {
    masteryTbody.innerHTML = '';
    const coldCfg = {
      coldBandLow: allSettings.coldBandLowOffset ?? 100,
      coldBandHigh: allSettings.coldBandHighOffset ?? 200,
      coldTimeCapMin: (allSettings.coldTimeCapMs ? Math.round(allSettings.coldTimeCapMs / 60000) : 45),
      coldWeeklyTarget: allSettings.coldTargetPerWeek ?? 4,
      refRatingMode: allSettings.ratingRefMode || "cf",
      manualRefRating: allSettings.manualRefRating || null
    };

    const allTagsSet = new Set();
    allSessions.forEach(s => (s.problemTags || []).forEach(t => allTagsSet.add(t)));

    const tagMasteryList = [];
    allTagsSet.forEach(tag => {
      const tagSessions = allSessions.filter(s => (s.problemTags || []).includes(tag));
      const coldSolves = tagSessions.filter(s => window.Cold.isCold(s, coldCfg));
      const fastSolves = coldSolves.filter(s => window.Cold.isFast(s, coldCfg));
      const notedSolves = coldSolves.filter(s => (s.ideaNote || '').trim().length >= 10);
      
      const hasRevisit14d = tagSessions.some(s => {
        if (!s.isRevisit || s.status !== 'ac') return false;
        if (s.hintUsed || s.editorialOpened) return false;
        const orig = allSessions.find(o => o.problemId === s.problemId && o.sessionId !== s.sessionId && o.startedAt < s.startedAt);
        if (orig && (s.startedAt - orig.startedAt) >= 14 * 24 * 3600 * 1000) return true;
        return false;
      });

      const level = window.Cold.tagLevel(tagSessions, coldCfg, hasRevisit14d);
      const lastCold = coldSolves.length > 0 ? Math.max(...coldSolves.map(s => s.endedAt || s.startedAt)) : null;

      tagMasteryList.push({
        tag,
        level,
        coldCount: coldSolves.length,
        fastCount: fastSolves.length,
        notesCount: notedSolves.length,
        lastCold
      });
    });

    tagMasteryList.sort((a, b) => {
      if (a.level !== b.level) return a.level - b.level;
      return a.coldCount - b.coldCount;
    });

    if (tagMasteryList.length === 0) {
      masteryTbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">No tags recorded yet</td></tr>`;
    } else {
      const LEVEL_COLORS = {
        0: 'var(--text-muted)',
        1: '#a0aec0',
        2: '#3182ce',
        3: '#38a169',
        4: '#d69e2e'
      };
      tagMasteryList.forEach(item => {
        const tr = document.createElement('tr');
        const lastColdStr = item.lastCold ? new Date(item.lastCold).toLocaleDateString() : '—';
        const color = LEVEL_COLORS[item.level] || 'inherit';
        tr.innerHTML = `
          <td style="font-weight:bold;">${item.tag}</td>
          <td><span class="badge" style="background:${color}22; color:${color}; border:1px solid ${color}66; font-weight:bold;">L${item.level}</span></td>
          <td>${item.coldCount}</td>
          <td>${item.fastCount}</td>
          <td>${item.notesCount}</td>
          <td>${lastColdStr}</td>
        `;
        masteryTbody.appendChild(tr);
      });
    }
  }
}

function renderRevisitQueue() {
  const tbody = document.querySelector('#revisit-table tbody');
  tbody.innerHTML = '';
  
  if (allQueue.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 40px; color: var(--text-muted);">Queue is empty.</td></tr>`;
    return;
  }

  allQueue.sort((a, b) => new Date(a.nextRevisitDate) - new Date(b.nextRevisitDate));

  allQueue.forEach((q, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="font-weight:bold;">${q.problemName || q.problemId}</td>
      <td>SQI: ${q.originalSqi}</td>
      <td>${q.reason}</td>
      <td style="font-weight:bold; color:${new Date(q.nextRevisitDate) <= new Date() ? 'var(--danger)' : 'inherit'};">${q.nextRevisitDate}</td>
      <td><button class="btn btn-secondary remove-queue-btn" data-queue-idx="${idx}">Remove</button></td>
    `;
    tbody.appendChild(tr);
  });
  
  document.querySelectorAll('.remove-queue-btn').forEach(btn => {
    btn.addEventListener('click', () => window.removeQueue(parseInt(btn.getAttribute('data-queue-idx'))));
  });
}

function renderContestsTable() {
  const tbody = document.querySelector('#contests-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  
  if (allContests.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 40px; color: var(--text-muted);">No contests found.</td></tr>`;
    return;
  }

  const sorted = [...allContests].sort((a, b) => b.startedAt - a.startedAt);

  sorted.forEach((c) => {
    const tr = document.createElement('tr');
    
    const d = new Date(c.startedAt);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
    
    const solvedCount = c.problems.filter(p => p.verdict === 'ac').length;
    const deltaStr = (c.netEloDelta >= 0 ? '+' : '') + c.netEloDelta;
    const deltaColor = c.netEloDelta >= 0 ? 'var(--success)' : 'var(--danger)';
    
    tr.style.cursor = 'pointer';
    tr.setAttribute('data-contest-id', c.contestId);
    tr.className = 'contest-row';
    
    tr.innerHTML = `
      <td>${dateStr}</td>
      <td><span class="badge ${c.status}">${c.status.replace('_', ' ')}</span></td>
      <td>${solvedCount} / ${c.problems.length}</td>
      <td style="color:${deltaColor}; font-weight:bold;">${deltaStr}</td>
      <td style="font-weight:bold;">${c.weightedSQI || '—'}</td>
      <td><button class="btn btn-secondary delete-contest-btn" data-contest-id="${c.contestId}" style="padding: 4px 10px; font-size: 12px; background: var(--val-red); color: white; width: auto; border: none;">Delete</button></td>
    `;
    tbody.appendChild(tr);
  });

  const btnRecalc = document.getElementById('btn-recalc-contests');
  if (btnRecalc) {
    btnRecalc.onclick = async () => {
      btnRecalc.disabled = true;
      btnRecalc.innerText = "Recalculating...";
      const didRepair = await repairContestsAndElo();
      await loadData();
      renderOverview();
      renderContestsTable();
      renderProblemsTable();
      await checkUpsolveDebt();
      btnRecalc.disabled = false;
      btnRecalc.innerText = didRepair ? "Recalculated!" : "Recalculate Contest Scores";
      setTimeout(() => {
        btnRecalc.innerText = "Recalculate Contest Scores";
      }, 2000);
    };
  }

  const modal = document.getElementById('contest-modal');
  const closeModalBtn = document.getElementById('close-modal-btn');
  if (closeModalBtn && modal) {
    closeModalBtn.onclick = () => { modal.style.display = 'none'; };
  }

  document.querySelectorAll('.contest-row').forEach(row => {
    row.addEventListener('click', () => {
      const contestId = row.getAttribute('data-contest-id');
      const c = allContests.find(cont => cont.contestId === contestId);
      if (!c) return;
      
      document.getElementById('modal-contest-title').innerText = `Contest Details (${new Date(c.startedAt).toLocaleDateString()})`;
      
      const upsolveList = document.getElementById('modal-upsolve-list');
      const solvedList = document.getElementById('modal-solved-list');
      upsolveList.innerHTML = '';
      solvedList.innerHTML = '';
      
      let upsolveCount = 0;
      let solvedCount = 0;
      
      c.problems.forEach(p => {
        const item = document.createElement('div');
        item.style.padding = "10px";
        item.style.background = "rgba(0,0,0,0.2)";
        item.style.border = "1px solid var(--secondary)";
        item.style.borderRadius = "4px";
        
        let url = p.url || `https://codeforces.com/contest/${p.contestId_cf}/problem/${p.problemIndex}`;
        item.innerHTML = `<strong>${p.slot} - <a href="${url}" target="_blank" style="color:var(--cyan); text-decoration:none;">${p.problemId}</a></strong>: ${p.problemName || "Unknown"} <span style="float:right; color:var(--text-muted);">Rating: ${p.problemRating || '?'}</span>`;
        
        if (p.verdict !== 'ac') {
          upsolveList.appendChild(item);
          upsolveCount++;
        } else {
          solvedList.appendChild(item);
          solvedCount++;
        }
      });
      
      document.getElementById('modal-upsolve-section').style.display = upsolveCount > 0 ? 'block' : 'none';
      document.getElementById('modal-solved-section').style.display = solvedCount > 0 ? 'block' : 'none';
      
      if (modal) modal.style.display = 'flex';
    });
  });

  document.querySelectorAll('.delete-contest-btn').forEach(btn => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const contestId = btn.getAttribute('data-contest-id');
      const c = allContests.find(cont => cont.contestId === contestId);
      if (!c) return;

      const delta = c.netEloDelta || 0;
      const confirmed = confirm(
        `Delete contest from ${new Date(c.startedAt).toLocaleDateString()}?\n\nAny Elo change (${delta >= 0 ? '+' : ''}${delta}) will be reverted.`
      );
      if (!confirmed) return;

      // Revert Elo
      if (c.netEloDelta) {
        allSettings.cpElo = Math.max(100, (allSettings.cpElo || 1500) - c.netEloDelta);
        await window.Storage.saveSettings(allSettings);
      }

      // Remove from contests
      const updatedContests = allContests.filter(cont => cont.contestId !== contestId);
      await window.Storage.set({ contests: updatedContests });

      // Clean up any remaining upsolve debt for this contest's problems
      const contestProblemIds = new Set((c.problems || []).map(p => p.problemId));
      let debt = await window.Storage.getUpsolveDebt();
      const newDebt = debt.filter(id => !contestProblemIds.has(id));
      if (newDebt.length !== debt.length) {
        await window.Storage.setUpsolveDebt(newDebt);
      }

      await loadData();
      renderOverview();
      renderContestsTable();
      renderProblemsTable();
      await checkUpsolveDebt();
      await checkActiveContestBanner();
    };
  });
}

function renderLedgerSection() {
  const ledgerContests = Object.values(allContestLedger || {}).sort((a, b) => (b.startTimeSeconds || 0) - (a.startTimeSeconds || 0));
  
  // Median unused minutes (last 5)
  const last5 = ledgerContests.filter(c => c.unusedMin != null).slice(0, 5);
  const statUnusedEl = document.getElementById('stat-unused-min');
  const statUnusedSub = document.getElementById('stat-unused-sub');
  if (statUnusedEl) {
    if (last5.length > 0 && window.Ledger) {
      const med = window.Ledger.median(last5.map(c => c.unusedMin));
      statUnusedEl.innerText = `${Math.round(med)} min`;
      if (statUnusedSub) statUnusedSub.innerText = `Based on last ${last5.length} rounds`;
    } else {
      statUnusedEl.innerText = '—';
      if (statUnusedSub) statUnusedSub.innerText = 'No sync data yet';
    }
  }

  // Ratio summary & Chart
  const ratios = window.Ledger ? window.Ledger.computeContestVsPracticeRatios(ledgerContests, allSessions) : [];
  const ratioSummaryEl = document.getElementById('ledger-ratio-summary');
  if (ratioSummaryEl) {
    const flaggedList = ratios.filter(r => r.flagged);
    if (flaggedList.length > 0) {
      ratioSummaryEl.innerHTML = flaggedList.map(r =>
        `<div style="color:var(--val-red); font-weight:bold; margin-bottom:2px;">Tier ${r.bucket}: ${r.ratio}x solve time (Practice: ${r.practiceMed}m, Contest: ${r.contestMed}m)</div>`
      ).join('');
    } else if (ratios.some(r => r.ratio != null)) {
      ratioSummaryEl.innerHTML = `<span style="color:var(--success);">All tiers have ratio &lt; 1.5. Clean pacing!</span>`;
    } else {
      ratioSummaryEl.innerHTML = `<span style="color:var(--text-muted);">Requires &ge; 3 solves per bucket in both contest and practice.</span>`;
    }
  }

  // Chart
  const ledgerChartCanvas = document.getElementById('chart-ledger-ratio');
  if (ledgerChartCanvas && window.Chart) {
    if (window.ledgerChartInstance) {
      window.ledgerChartInstance.destroy();
    }
    const validBuckets = ratios.filter(r => r.contestMed != null || r.practiceMed != null);
    if (validBuckets.length > 0) {
      window.ledgerChartInstance = new Chart(ledgerChartCanvas, {
        type: 'bar',
        data: {
          labels: validBuckets.map(b => String(b.bucket)),
          datasets: [
            {
              label: 'Practice Median (min)',
              data: validBuckets.map(b => b.practiceMed || 0),
              backgroundColor: '#2ecc71'
            },
            {
              label: 'Contest Median (min)',
              data: validBuckets.map(b => b.contestMed || 0),
              backgroundColor: validBuckets.map(b => b.flagged ? '#ff4655' : '#3498db')
            }
          ]
        },
        options: {
          responsive: true,
          scales: {
            y: { title: { display: true, text: 'Median Solve Time (min)' }, beginAtZero: true }
          }
        }
      });
    }
  }

  // Ledger Table
  const tbody = document.querySelector('#ledger-table tbody');
  if (tbody) {
    tbody.innerHTML = '';
    if (ledgerContests.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:30px; color:var(--text-muted);">No contests synced yet. Click "Sync Real Contest Ledger" above to pull your contest history.</td></tr>`;
    } else {
      ledgerContests.forEach(c => {
        const tr = document.createElement('tr');
        const dateStr = c.startTimeSeconds ? new Date(c.startTimeSeconds * 1000).toISOString().split('T')[0] : '—';
        const delta = (c.oldRating != null && c.newRating != null) ? (c.newRating - c.oldRating) : null;
        const deltaStr = delta != null ? (delta >= 0 ? `+${delta}` : String(delta)) : '—';
        const deltaColor = delta != null ? (delta >= 0 ? 'var(--success)' : 'var(--val-red)') : 'inherit';
        const solvedCount = c.solved ? c.solved.length : 0;
        const lastSolveMin = (c.solved && c.solved.length > 0) ? `${c.solved[c.solved.length - 1].solvedAtMin}m` : '—';
        const unusedMinStr = c.unusedMin != null ? `${c.unusedMin}m` : '—';

        tr.innerHTML = `
          <td>${dateStr}</td>
          <td><strong>${c.name || 'Contest #' + c.contestId}</strong></td>
          <td>${c.rank != null ? c.rank : '—'}</td>
          <td style="color:${deltaColor}; font-weight:bold;">${deltaStr}</td>
          <td>${solvedCount}</td>
          <td>${lastSolveMin}</td>
          <td>${unusedMinStr}</td>
          <td><button class="btn btn-secondary toggle-ledger-detail" data-cid="${c.contestId}" style="padding:2px 8px; font-size:11px;">Details</button></td>
        `;
        tbody.appendChild(tr);

        // Detail row
        const detailTr = document.createElement('tr');
        detailTr.id = `ledger-detail-${c.contestId}`;
        detailTr.style.display = 'none';
        detailTr.style.backgroundColor = 'rgba(0,0,0,0.15)';
        
        const solvedDetails = (c.solved || []).map(p =>
          `<span style="margin-right:12px;"><strong>${p.index}</strong> (*${p.rating || '?'}) — ${p.incrementalMin}m (+${p.nonOkBefore} WA)</span>`
        ).join('');
        const unsolvedDetails = (c.attemptedUnsolved || []).map(p =>
          `<span style="margin-right:12px; color:var(--val-red);"><strong>${p.index}</strong> (Unsolved, ${p.nonOk} fails)</span>`
        ).join('');

        detailTr.innerHTML = `
          <td colspan="8" style="padding:10px 15px; font-size:12px; font-family:var(--font-mono);">
            <div style="margin-bottom:4px;"><strong>Solved Problems:</strong> ${solvedDetails || 'None'}</div>
            ${unsolvedDetails ? `<div><strong>Attempted &amp; Unsolved:</strong> ${unsolvedDetails}</div>` : ''}
          </td>
        `;
        tbody.appendChild(detailTr);
      });

      document.querySelectorAll('.toggle-ledger-detail').forEach(btn => {
        btn.onclick = () => {
          const cid = btn.getAttribute('data-cid');
          const dRow = document.getElementById(`ledger-detail-${cid}`);
          if (dRow) {
            dRow.style.display = dRow.style.display === 'none' ? 'table-row' : 'none';
          }
        };
      });
    }
  }

  // Setup sync button handler
  const syncBtn = document.getElementById('btn-sync-ledger');
  if (syncBtn && !syncBtn._bound) {
    syncBtn._bound = true;
    syncBtn.onclick = () => {
      syncBtn.disabled = true;
      syncBtn.innerText = 'Syncing...';
      chrome.runtime.sendMessage({ type: 'SYNC_CONTEST_LEDGER' }, async (res) => {
        syncBtn.disabled = false;
        syncBtn.innerText = 'Sync Real Contest Ledger';
        if (res && res.success) {
          allContestLedger = await window.Storage.getContestLedger();
          renderLedgerSection();
          alert(`Ledger synced successfully! (${res.syncedContests || 0} contests updated)`);
        } else {
          alert((res && res.error) || 'Failed to sync contest ledger.');
        }
      });
    };
  }
}

window.removeQueue = async (idx) => {
  allQueue.splice(idx, 1);
  await window.Storage.setRevisitQueue(allQueue);
  renderRevisitQueue();
};

window.deleteSession = async (sessionId) => {
  if (!confirm("Are you sure you want to permanently delete this session?")) return;
  
  const index = allSessions.findIndex(s => s.sessionId === sessionId);
  if (index !== -1) {
    allSessions.splice(index, 1);
    await window.Storage.set({ sessions: allSessions });
    
    // Fix total sessions count
    allSettings.totalSessions = allSessions.length;
    await window.Storage.saveSettings(allSettings);
    
    // Reload UI
    renderOverview();
    renderProblemsTable();
    renderCharts();
  }
};

function setupFindMatchButton() {
  const btn = document.getElementById('header-find-match');
  if (!btn) return;
  btn.onclick = async () => {
    const activeSession = await window.Storage.getActiveSession();
    const activeContest = await window.Storage.getActiveContest();
    
    if (activeSession && activeSession.status === 'in_progress') {
      alert("You have an active practice session. End it before starting a match.");
      return;
    }
    if (activeContest && activeContest.status === 'in_progress') {
      alert("You have an active contest in progress. End it before starting a match.");
      return;
    }
    if (!allSettings.cfHandle) {
      alert("Set your CF handle in Settings first.");
      return;
    }
    
    const solvedCache = await window.Storage.getSolvedCache();
    if (!solvedCache) {
      alert("Please sync your solve history in Settings first!");
      return;
    }
    
    chrome.tabs.create({ url: chrome.runtime.getURL('matchmaking/match.html') });
  };
}

function calculateDefaultTiers(count, center) {
  center = Math.round(center / 100) * 100;
  let tiers = [];
  if (count === 1) {
    tiers.push(center);
  } else if (count === 2) {
    tiers.push(center - 100, center + 100);
  } else if (count === 3) {
    tiers.push(center - 200, center, center + 200);
  } else {
    tiers.push(center - 200, center - 200); // 2 easy
    tiers.push(center, center); // 2 medium
    const remaining = count - 4;
    for (let i = 0; i < remaining - 1; i++) {
      tiers.push(center + 200); // hard
    }
    if (remaining > 0) {
      tiers.push(center + 400); // 1 reach
    }
  }
  return tiers;
}

function findProblemByQuestionId(problems, qId) {
  if (!qId) return null;
  const cleaned = qId.trim().toUpperCase();
  // Match patterns like "1950A", "1950/A", "1950 A", "1950-A", "1950_A"
  const match = cleaned.match(/^(\d+)\s*[\/\-_\s]?\s*([A-Z0-9]+)$/);
  if (match) {
    const cId = parseInt(match[1]);
    const pIdx = match[2];
    const found = problems.find(p => p.contestId === cId && String(p.index).toUpperCase() === pIdx);
    if (found) return found;
  }
  const normCleaned = cleaned.replace(/[\s\/\-_]/g, '');
  return problems.find(p => (String(p.contestId) + String(p.index)).toUpperCase() === normCleaned) || null;
}

function findProblemByCriteria(problems, customRating, customTag, defaultTierRating, usedIds, selectedProblemIds, eraProblems) {
  const normTag = customTag ? customTag.trim().toLowerCase() : '';
  const hasTag = Boolean(normTag);
  const hasCustomRating = customRating !== null && customRating !== undefined && !isNaN(customRating);
  const targetRating = hasCustomRating ? customRating : defaultTierRating;

  const matchesTag = (p) => {
    if (!hasTag) return true;
    if (!p.tags || !Array.isArray(p.tags)) return false;
    return p.tags.some(t => {
      const lower = t.toLowerCase();
      return lower === normTag || lower.includes(normTag);
    });
  };

  const isValid = (p) => p.contestId != null && !isSpecialProblem(p);
  const isAvailable = (p) => !selectedProblemIds.has(String(p.contestId) + p.index);

  const pools = [
    { list: eraProblems, checkUsed: true },
    { list: eraProblems, checkUsed: false },
    { list: problems, checkUsed: true },
    { list: problems, checkUsed: false }
  ];

  const tolerances = hasCustomRating ? [0, 50, 100, 200, 300] : [100, 200, 300];

  for (const pool of pools) {
    if (!pool.list || pool.list.length === 0) continue;
    for (const tol of tolerances) {
      const candidates = pool.list.filter(p => {
        if (!isValid(p)) return false;
        if (!isAvailable(p)) return false;
        if (pool.checkUsed && usedIds.has(String(p.contestId) + p.index)) return false;
        if (!matchesTag(p)) return false;
        if (p.rating == null) return false;
        if (tol === 0) {
          return p.rating === targetRating;
        } else {
          return Math.abs(p.rating - targetRating) <= tol;
        }
      });

      if (candidates.length > 0) {
        return selectBiasedProblem(candidates);
      }
    }
  }

  // If still no problem found, but tag was specified, try any rating matching the tag
  if (hasTag) {
    for (const pool of pools) {
      if (!pool.list || pool.list.length === 0) continue;
      const candidates = pool.list.filter(p => {
        if (!isValid(p)) return false;
        if (!isAvailable(p)) return false;
        if (pool.checkUsed && usedIds.has(String(p.contestId) + p.index)) return false;
        return matchesTag(p);
      });
      if (candidates.length > 0) {
        return selectBiasedProblem(candidates);
      }
    }
  }

  // If still no problem found, but custom rating was specified (no tag):
  if (hasCustomRating && !hasTag) {
    for (const pool of pools) {
      if (!pool.list || pool.list.length === 0) continue;
      const candidates = pool.list.filter(p => {
        if (!isValid(p)) return false;
        if (!isAvailable(p)) return false;
        if (pool.checkUsed && usedIds.has(String(p.contestId) + p.index)) return false;
        return p.rating != null && Math.abs(p.rating - targetRating) <= 400;
      });
      if (candidates.length > 0) {
        return selectBiasedProblem(candidates);
      }
    }
  }

  return null;
}

function renderContestProblemSlots() {
  const container = document.getElementById('contest-problem-slots');
  if (!container) return;

  const countInput = document.getElementById('create-contest-count');
  let count = parseInt(countInput ? countInput.value : "7");
  if (isNaN(count) || count < 1) count = 7;
  if (count > 26) count = 26;

  const centerOffset = parseInt(document.getElementById('create-contest-center')?.value || "100");
  const userElo = allSettings?.cpElo ?? 1500;
  const roundedElo = Math.round(userElo / 100) * 100;
  const center = roundedElo + centerOffset;
  const tiers = calculateDefaultTiers(count, center);

  // Preserve existing inputs
  const existingValues = [];
  for (let i = 0; i < 26; i++) {
    const rEl = document.getElementById(`slot-rating-${i}`);
    const tEl = document.getElementById(`slot-tag-${i}`);
    const qEl = document.getElementById(`slot-qid-${i}`);
    if (rEl || tEl || qEl) {
      existingValues[i] = {
        rating: rEl ? rEl.value : '',
        tag: tEl ? tEl.value : '',
        qid: qEl ? qEl.value : ''
      };
    }
  }

  container.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const slotLetter = String.fromCharCode(65 + i);
    const expectedRating = tiers[i] || center;
    const saved = existingValues[i] || { rating: '', tag: '', qid: '' };

    const row = document.createElement('div');
    row.className = 'problem-slot-row';
    row.style.cssText = 'display:flex; gap:10px; align-items:center; background:rgba(0,0,0,0.15); padding:6px 12px; border-radius:4px; border:1px solid rgba(236,232,225,0.05);';
    row.innerHTML = `
      <div style="width:36px; font-weight:bold; font-size:15px; color:var(--cyan); text-align:center; font-family:var(--font-mono);">${slotLetter}</div>
      <div class="form-group" style="flex:1; min-width:100px; margin-bottom:0;">
        <input type="number" id="slot-rating-${i}" placeholder="Auto (${expectedRating})" value="${saved.rating}" step="100" min="800" max="3500" style="padding:8px; font-size:13px;">
      </div>
      <div class="form-group" style="flex:1.5; min-width:140px; margin-bottom:0;">
        <input type="text" id="slot-tag-${i}" list="cf-tags-list" placeholder="Any tag" value="${saved.tag}" style="padding:8px; font-size:13px;">
      </div>
      <div class="form-group" style="flex:1.5; min-width:140px; margin-bottom:0;">
        <input type="text" id="slot-qid-${i}" placeholder="e.g. 1950A" value="${saved.qid}" style="padding:8px; font-size:13px;">
      </div>
    `;
    container.appendChild(row);
  }
}

let generatedContestProblems = [];
function setupContestCreation() {
  const btnGenerate = document.getElementById('btn-generate-contest');
  const btnRegenerate = document.getElementById('btn-regenerate-contest');
  const btnStart = document.getElementById('btn-start-contest');
  const preview = document.getElementById('contest-preview');
  const previewProblems = document.getElementById('preview-problems');
  
  if (!btnGenerate) return;

  // Initialize problem slots and bind listeners
  renderContestProblemSlots();
  document.getElementById('create-contest-count')?.addEventListener('input', renderContestProblemSlots);
  document.getElementById('create-contest-center')?.addEventListener('change', renderContestProblemSlots);

  // Apply to all slots button
  const btnApplyGlobal = document.getElementById('btn-apply-global-filters');
  if (btnApplyGlobal) {
    btnApplyGlobal.onclick = () => {
      const gRating = document.getElementById('create-contest-global-rating')?.value.trim() || '';
      const gTag = document.getElementById('create-contest-global-tag')?.value.trim() || '';
      const gQidsRaw = document.getElementById('create-contest-global-qid')?.value.trim() || '';
      const gQids = gQidsRaw ? gQidsRaw.split(/[\s,]+/).filter(Boolean) : [];

      const count = parseInt(document.getElementById('create-contest-count')?.value || "7");
      for (let i = 0; i < count; i++) {
        if (gRating) {
          const rEl = document.getElementById(`slot-rating-${i}`);
          if (rEl) rEl.value = gRating;
        }
        if (gTag) {
          const tEl = document.getElementById(`slot-tag-${i}`);
          if (tEl) tEl.value = gTag;
        }
        if (gQids[i]) {
          const qEl = document.getElementById(`slot-qid-${i}`);
          if (qEl) qEl.value = gQids[i];
        }
      }
    };
  }

  // Clear all button
  const btnClearFilters = document.getElementById('btn-clear-custom-filters');
  if (btnClearFilters) {
    btnClearFilters.onclick = () => {
      const gR = document.getElementById('create-contest-global-rating');
      if (gR) gR.value = '';
      const gT = document.getElementById('create-contest-global-tag');
      if (gT) gT.value = '';
      const gQ = document.getElementById('create-contest-global-qid');
      if (gQ) gQ.value = '';

      const count = parseInt(document.getElementById('create-contest-count')?.value || "7");
      for (let i = 0; i < count; i++) {
        const rEl = document.getElementById(`slot-rating-${i}`);
        if (rEl) rEl.value = '';
        const tEl = document.getElementById(`slot-tag-${i}`);
        if (tEl) tEl.value = '';
        const qEl = document.getElementById(`slot-qid-${i}`);
        if (qEl) qEl.value = '';
      }
    };
  }

  const generate = async () => {
    btnGenerate.disabled = true;
    btnGenerate.innerText = "Generating...";
    
    const countInput = document.getElementById('create-contest-count').value;
    const count = parseInt(countInput);
    if (isNaN(count) || count < 1 || count > 26) {
      alert("Number of problems must be between 1 and 26.");
      btnGenerate.disabled = false;
      btnGenerate.innerText = "Generate Problem Set";
      return;
    }

    const centerOffset = parseInt(document.getElementById('create-contest-center').value);
    const userElo = allSettings.cpElo ?? 1500;
    const roundedElo = Math.round(userElo / 100) * 100;
    const center = roundedElo + centerOffset;

    const tiers = calculateDefaultTiers(count, center);

    const overrideInput = document.getElementById('create-contest-override');
    const overrideId = overrideInput ? overrideInput.value.trim() : "";

    const problems = await window.CFApi.getProblemsetProblems();
    if (!problems) {
      alert("Failed to load problemset. Please check your internet connection.");
      btnGenerate.disabled = false;
      btnGenerate.innerText = "Generate Problem Set";
      return;
    }

    if (overrideId) {
      generatedContestProblems = problems.filter(p => p.contestId == overrideId);
      if (generatedContestProblems.length === 0) {
        alert("No problems found for Contest ID " + overrideId);
        btnGenerate.disabled = false;
        btnGenerate.innerText = "Generate Problem Set";
        return;
      }
      generatedContestProblems.sort((a,b) => a.index.localeCompare(b.index));
    } else {
      const globalRatingStr = (document.getElementById('create-contest-global-rating')?.value || '').trim();
      const globalTag = (document.getElementById('create-contest-global-tag')?.value || '').trim();
      const globalQidsRaw = (document.getElementById('create-contest-global-qid')?.value || '').trim();
      const globalQids = globalQidsRaw ? globalQidsRaw.split(/[\s,]+/).filter(Boolean) : [];

      const slotConfigs = [];
      let anyCustomInput = Boolean(globalRatingStr || globalTag || globalQids.length > 0);

      for (let i = 0; i < count; i++) {
        const slotRatingStr = (document.getElementById(`slot-rating-${i}`)?.value || '').trim();
        const slotTag = (document.getElementById(`slot-tag-${i}`)?.value || '').trim();
        const slotQid = (document.getElementById(`slot-qid-${i}`)?.value || '').trim();

        const qid = slotQid || globalQids[i] || '';
        const ratingVal = slotRatingStr || globalRatingStr;
        const rating = ratingVal ? parseInt(ratingVal) : null;
        const tag = slotTag || globalTag || '';

        if (qid || ratingVal || tag) {
          anyCustomInput = true;
        }

        slotConfigs.push({
          slotLetter: String.fromCharCode(65 + i),
          qid,
          rating,
          tag,
          tierRating: tiers[i] || center
        });
      }

      const solvedCache = await window.Storage.getSolvedCache();
      const matchedIds = await window.Storage.getMatchedProblemIds();
      const usedIds = new Set([
        ...(solvedCache?.solvedIds ?? []),
        ...matchedIds
      ]);

      const allEligible = problems.filter(p => p.contestId != null && !usedIds.has(String(p.contestId) + p.index) && !isSpecialProblem(p));
      const fallbackList = allEligible.length > 0 ? allEligible : problems.filter(p => p.contestId != null && !isSpecialProblem(p));
      const anchorContestId = selectBiasedProblem(fallbackList).contestId;
      const eraProblems = problems.filter(p => p.contestId != null && !isSpecialProblem(p) && Math.abs(p.contestId - anchorContestId) <= 250);

      const genericTags = new Set(["implementation", "math", "greedy", "brute force", "constructive algorithms", "sortings"]);
      const tagCounts = {};

      generatedContestProblems = [];
      const selectedProblemIds = new Set();

      for (let i = 0; i < count; i++) {
        const config = slotConfigs[i];
        let selected = null;

        // 1. Question ID if provided, overrides others
        if (config.qid) {
          selected = findProblemByQuestionId(problems, config.qid);
          if (!selected) {
            alert(`Problem not found for Question ID "${config.qid}" (Slot ${config.slotLetter}). Please verify the contest ID and index (e.g. 1950A or 1950/A).`);
            btnGenerate.disabled = false;
            btnGenerate.innerText = "Generate Problem Set";
            return;
          }
          const id = String(selected.contestId) + selected.index;
          if (selectedProblemIds.has(id)) {
            alert(`Duplicate problem detected: ${id} is selected multiple times (Slot ${config.slotLetter}).`);
            btnGenerate.disabled = false;
            btnGenerate.innerText = "Generate Problem Set";
            return;
          }
        } 
        // 2. Custom criteria: Rating, Tag, or Rating + Tag combined
        else if (config.rating !== null || config.tag !== '') {
          selected = findProblemByCriteria(
            problems,
            config.rating,
            config.tag,
            config.tierRating,
            usedIds,
            selectedProblemIds,
            eraProblems
          );

          if (!selected) {
            const desc = [
              config.rating !== null ? `Rating ${config.rating}` : '',
              config.tag !== '' ? `Tag "${config.tag}"` : ''
            ].filter(Boolean).join(' + ');

            alert(`Could not find a problem for Slot ${config.slotLetter} matching ${desc}. Please try adjusting or broadening your criteria.`);
            btnGenerate.disabled = false;
            btnGenerate.innerText = "Generate Problem Set";
            return;
          }
        } 
        // 3. All left blank: Standard way of problem generation
        else {
          const targetRating = config.tierRating;
          let eligible = eraProblems.filter(p =>
            Math.abs(p.rating - targetRating) <= 100 &&
            !usedIds.has(String(p.contestId) + p.index) &&
            !selectedProblemIds.has(String(p.contestId) + p.index) &&
            !isSpecialProblem(p) &&
            (!p.tags || !p.tags.some(t => !genericTags.has(t) && (tagCounts[t] || 0) >= 2))
          );

          if (eligible.length === 0) {
            eligible = eraProblems.filter(p =>
              Math.abs(p.rating - targetRating) <= 300 &&
              !usedIds.has(String(p.contestId) + p.index) &&
              !selectedProblemIds.has(String(p.contestId) + p.index) &&
              !isSpecialProblem(p) &&
              (!p.tags || !p.tags.some(t => !genericTags.has(t) && (tagCounts[t] || 0) >= 2))
            );
          }

          if (eligible.length === 0) {
            eligible = problems.filter(p =>
              Math.abs(p.rating - targetRating) <= 300 &&
              !usedIds.has(String(p.contestId) + p.index) &&
              !selectedProblemIds.has(String(p.contestId) + p.index) &&
              !isSpecialProblem(p)
            );
          }

          if (eligible.length === 0) {
            eligible = problems.filter(p =>
              p.contestId != null &&
              !selectedProblemIds.has(String(p.contestId) + p.index) &&
              !isSpecialProblem(p)
            );
          }

          if (eligible.length > 0) {
            selected = selectBiasedProblem(eligible);
          } else {
            alert(`Could not find a suitable problem for Slot ${config.slotLetter}.`);
            btnGenerate.disabled = false;
            btnGenerate.innerText = "Generate Problem Set";
            return;
          }
        }

        const probId = String(selected.contestId) + selected.index;
        selectedProblemIds.add(probId);
        usedIds.add(probId);
        generatedContestProblems.push(selected);

        if (selected.tags) {
          selected.tags.forEach(t => {
            if (!genericTags.has(t)) {
              tagCounts[t] = (tagCounts[t] || 0) + 1;
            }
          });
        }
      }

      // If NO custom input was provided across the whole contest,
      // shuffle problems like standard generation.
      // If ANY custom input was provided, preserve the slot order (A, B, C...).
      if (!anyCustomInput) {
        generatedContestProblems.sort(() => Math.random() - 0.5);
      }
    }

    const countToRender = overrideId ? generatedContestProblems.length : count;
    const slots = Array.from({length: countToRender}, (_, i) => String.fromCharCode(65 + i));
    
    previewProblems.innerHTML = '';
    generatedContestProblems.forEach((p, i) => {
      const pDiv = document.createElement('div');
      pDiv.style.padding = "10px";
      pDiv.style.background = "rgba(0,0,0,0.2)";
      pDiv.style.border = "1px solid var(--secondary)";
      pDiv.style.borderRadius = "4px";
      pDiv.innerHTML = `<strong>${slots[i] || '?'}</strong> <span style="color:var(--text-muted); margin-left:10px;">[??? — Rating Hidden]</span>`;
      previewProblems.appendChild(pDiv);
    });

    preview.style.display = 'block';
    btnGenerate.disabled = false;
    btnGenerate.innerText = "Generate Problem Set";
  };

  btnGenerate.onclick = generate;
  btnRegenerate.onclick = generate;

  btnStart.onclick = async () => {
    const activeSession = await window.Storage.getActiveSession();
    const activeContest = await window.Storage.getActiveContest();
    if (activeSession && activeSession.status === 'in_progress') {
      alert("You have an active practice session. End it before starting a contest.");
      return;
    }
    if (activeContest && activeContest.status === 'in_progress') {
      alert("You have an active contest in progress. End it before starting a new one.");
      return;
    }
    
    const durationInput = document.getElementById('create-contest-duration').value;
    const duration = parseInt(durationInput);
    if (isNaN(duration) || duration < 1) {
      alert("Duration must be at least 1 minute.");
      return;
    }

    if (generatedContestProblems.length === 0) return;

    const slots = Array.from({length: generatedContestProblems.length}, (_, i) => String.fromCharCode(65 + i));
    const contestProblems = generatedContestProblems.map((p, i) => ({
      slot: slots[i],
      problemId: String(p.contestId) + p.index,
      contestId_cf: String(p.contestId),
      problemIndex: p.index,
      problemRating: p.rating || 1500,
      problemName: p.name,
      url: `https://codeforces.com/contest/${p.contestId}/problem/${p.index}`,
      timerStartedAt: null,
      totalActiveTime: 0,
      phase: "not_started",
      phase1Duration: null,
      phase2Duration: null,
      attempts: 0,
      waCount: 0,
      sessionId: null,
      verdict: null,
      sqi: null,
      eloDelta: null,
      lastActiveAt: null,
      timerIntervals: []
    }));

    const now = Date.now();
    const contest = {
      contestId: "contest_" + now + "_" + Math.random().toString(36).substr(2, 9),
      createdAt: now,
      startedAt: now,
      endedAt: null,
      durationMinutes: duration,
      status: "in_progress",
      problems: contestProblems,
      netEloDelta: null,
      weightedSQI: null,
      totalSessions: 0
    };

    await window.Storage.saveActiveContest(contest);
    
    chrome.runtime.sendMessage({
      type: "CREATE_CONTEST_ALARM",
      when: now + (duration * 60000)
    });

    chrome.tabs.create({ url: chrome.runtime.getURL('contest/contest.html') });
  };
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
