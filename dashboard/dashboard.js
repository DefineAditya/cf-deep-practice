let allSessions = [];
let allSettings = {};
let allQueue = [];
let allContests = [];

let currentSortColumn = 'startedAt';
let currentSortDesc = true;

document.addEventListener('DOMContentLoaded', async () => {
  await loadData();
  setupTabs();
  setupSettings();
  renderOverview();
  renderProblemsTable();
  renderCharts();
  renderRevisitQueue();
  renderContestsTable();
  setupFindMatchButton();
  setupContestCreation();
  await checkUpsolveDebt();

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
  allSessions = await window.Storage.getSessions();
  allSettings = await window.Storage.getSettings();
  allQueue = await window.Storage.getRevisitQueue();
  allContests = await window.Storage.getAllContests();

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
    
    document.getElementById('group-edit-min').style.display = document.getElementById('set-edit-mode').value === 'timed' ? 'block' : 'none';
    modal.classList.add('active');
  };

  document.getElementById('set-edit-mode').onchange = (e) => {
    document.getElementById('group-edit-min').style.display = e.target.value === 'timed' ? 'block' : 'none';
  };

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
      contestModeDefaultDuration: Math.max(30, parseInt(document.getElementById('set-contest').value) || 120)
    };
    
    await window.Storage.saveSettings(allSettings);
    modal.classList.remove('active');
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
    
    tr.innerHTML = `
      <td><a href="${s.url}" target="_blank" style="text-decoration:none; color:var(--primary); font-weight:bold;">${s.problemName}</a> <span style="color:var(--text-muted); font-size:0.85em;">*${s.problemRating||'N/A'}</span></td>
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

  // Chart 4: Phase Split vs SQI
  new Chart(document.getElementById('chart-phase'), {
    type: 'scatter',
    data: {
      datasets: [{
        label: 'Sessions',
        data: acSessions.map(s => {
          const total = s.endedAt - s.startedAt;
          const p1 = s.attempts.reduce((acc, a) => acc + (a.phase1Duration||0), 0);
          return { x: (p1 / total) * 100, y: s.sqi };
        }),
        backgroundColor: '#9b59b6'
      }]
    },
    options: { scales: { x: { title: { display: true, text: 'Phase 1 % of Total Time' }, min: 0, max: 100 }, y: { title: { display: true, text: 'SQI' }, min: 0, max: 100 } } }
  });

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
    `;
    tbody.appendChild(tr);
  });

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

let generatedContestProblems = [];
function setupContestCreation() {
  const btnGenerate = document.getElementById('btn-generate-contest');
  const btnRegenerate = document.getElementById('btn-regenerate-contest');
  const btnStart = document.getElementById('btn-start-contest');
  const preview = document.getElementById('contest-preview');
  const previewProblems = document.getElementById('preview-problems');
  
  if (!btnGenerate) return;

  const generate = async () => {
    btnGenerate.disabled = true;
    btnGenerate.innerText = "Generating...";
    
    const countInput = document.getElementById('create-contest-count').value;
    const count = parseInt(countInput);
    if (isNaN(count) || count < 1) {
      alert("Number of problems must be at least 1.");
      btnGenerate.disabled = false;
      btnGenerate.innerText = "Generate Problem Set";
      return;
    }

    const centerOffset = parseInt(document.getElementById('create-contest-center').value);
    const userElo = allSettings.cpElo ?? 1500;
    const center = userElo + centerOffset;

    let tiers = [];
    if (count === 1) tiers.push(center);
    else if (count === 2) tiers.push(center - 100, center + 100);
    else if (count === 3) tiers.push(center - 200, center, center + 200);
    else {
      tiers.push(center - 200, center - 200); // 2 easy
      tiers.push(center, center); // 2 medium
      const remaining = count - 4;
      for (let i = 0; i < remaining - 1; i++) {
        tiers.push(center + 200); // hard
      }
      if (remaining > 0) tiers.push(center + 400); // 1 reach
    }

    const overrideInput = document.getElementById('create-contest-override');
    const overrideId = overrideInput ? overrideInput.value.trim() : "";

    const problems = await window.CFApi.getProblemsetProblems();
    if (!problems) {
      alert("Failed to load problemset.");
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
      const solvedCache = await window.Storage.getSolvedCache();
      const matchedIds = await window.Storage.getMatchedProblemIds();
      const usedIds = new Set([
        ...(solvedCache?.solvedIds ?? []),
        ...matchedIds
      ]);

      const allEligible = problems.filter(p => p.contestId != null && !usedIds.has(String(p.contestId) + p.index) && !(p.tags && p.tags.includes('special problem')));
      if (allEligible.length === 0) {
        alert("No eligible problems found.");
        btnGenerate.disabled = false;
        btnGenerate.innerText = "Generate Problem Set";
        return;
      }
      
      const anchorContestId = allEligible[Math.floor(Math.random() * allEligible.length)].contestId;
      const eraProblems = problems.filter(p => p.contestId != null && Math.abs(p.contestId - anchorContestId) <= 250);

      const genericTags = new Set(["implementation", "math", "greedy", "brute force", "constructive algorithms", "sortings"]);
      const tagCounts = {};

      generatedContestProblems = [];
      for (const targetRating of tiers) {
        let eligible = eraProblems.filter(p =>
          Math.abs(p.rating - targetRating) <= 100 &&
          !usedIds.has(String(p.contestId) + p.index) &&
          !generatedContestProblems.some(sel => String(sel.contestId) + sel.index === String(p.contestId) + p.index) &&
          !(p.tags && p.tags.includes('special problem')) &&
          (!p.tags || !p.tags.some(t => !genericTags.has(t) && (tagCounts[t] || 0) >= 2))
        );

        if (eligible.length === 0) {
          eligible = eraProblems.filter(p =>
            Math.abs(p.rating - targetRating) <= 300 &&
            !usedIds.has(String(p.contestId) + p.index) &&
            !generatedContestProblems.some(sel => String(sel.contestId) + sel.index === String(p.contestId) + p.index) &&
            !(p.tags && p.tags.includes('special problem')) &&
            (!p.tags || !p.tags.some(t => !genericTags.has(t) && (tagCounts[t] || 0) >= 2))
          );
        }

        if (eligible.length === 0) {
          eligible = problems.filter(p =>
            Math.abs(p.rating - targetRating) <= 300 &&
            !usedIds.has(String(p.contestId) + p.index) &&
            !generatedContestProblems.some(sel => String(sel.contestId) + sel.index === String(p.contestId) + p.index) &&
            !(p.tags && p.tags.includes('special problem'))
          );
        }

        if (eligible.length > 0) {
          const selected = eligible[Math.floor(Math.random() * eligible.length)];
          generatedContestProblems.push(selected);
          usedIds.add(String(selected.contestId) + selected.index);
          
          if (selected.tags) {
            selected.tags.forEach(t => {
              if (!genericTags.has(t)) {
                tagCounts[t] = (tagCounts[t] || 0) + 1;
              }
            });
          }
        }
      }
      
      generatedContestProblems.sort(() => Math.random() - 0.5);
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
