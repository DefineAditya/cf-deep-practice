let currentMatchedProblem = null;
let rerollCount = 0;
const MAX_REROLLS = 3;

document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('btn-reroll').addEventListener('click', handleReroll);
  document.getElementById('btn-start').addEventListener('click', handleStartSession);
  
  await runMatchmaking();
});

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
    if (nameLower.includes('april fool') || nameLower.includes('kotlin hero') || nameLower.includes('q#')) {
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

async function findMatchmakingProblem(userElo) {
  const problems = await window.CFApi.getProblemsetProblems();
  if (!problems) return null;
  
  const solvedCache = await window.Storage.getSolvedCache();
  const matchedIds = await window.Storage.getMatchedProblemIds();

  const roundedElo = Math.round(userElo / 100) * 100;
  const minRating = roundedElo - 50;
  const maxRating = roundedElo + 200;

  const excluded = new Set([
    ...(solvedCache?.solvedIds ?? []),
    ...matchedIds
  ]);

  let eligible = problems.filter(p =>
    p.rating >= minRating &&
    p.rating <= maxRating &&
    !excluded.has(String(p.contestId) + p.index) &&
    p.contestId != null &&
    !isSpecialProblem(p)
  );

  const allSessions = await window.Storage.getSessions();
  const tagMastery = {};
  
  for (const s of allSessions) {
    if (s.status !== "ac" && s.status !== "abandoned" && s.status !== "gave_up") continue;
    for (const tag of (s.problemTags || [])) {
      if (tag.startsWith('*')) continue;
      if (!tagMastery[tag]) tagMastery[tag] = { count: 0, sqiSum: 0 };
      tagMastery[tag].count++;
      tagMastery[tag].sqiSum += s.sqi !== null ? s.sqi : 0;
    }
  }
  
  const tagList = [];
  for (const tag in tagMastery) {
    if (tagMastery[tag].count >= 3) {
      tagList.push({ tag, avgSqi: tagMastery[tag].sqiSum / tagMastery[tag].count });
    }
  }
  tagList.sort((a, b) => a.avgSqi - b.avgSqi);
  const bottom25Count = Math.max(1, Math.floor(tagList.length * 0.25));
  const bottomTags = new Set(tagList.slice(0, bottom25Count).map(t => t.tag));

  if (bottomTags.size > 0) {
    const priorityEligible = eligible.filter(p => p.tags && p.tags.some(t => bottomTags.has(t)));
    if (priorityEligible.length > 0) eligible = priorityEligible;
  }

  if (eligible.length === 0) {
    return findMatchmakingProblemWidened(problems, userElo, excluded, 1, bottomTags);
  }

  return selectBiasedProblem(eligible);
}

function findMatchmakingProblemWidened(problems, userElo, excluded, attempt, bottomTags = new Set()) {
  if (attempt > 3) return null;

  const roundedElo = Math.round(userElo / 100) * 100;
  const expansion = attempt * 100;

  let eligible = problems.filter(p =>
    p.rating >= (roundedElo - 50 - expansion) &&
    p.rating <= (roundedElo + 200 + expansion) &&
    !excluded.has(String(p.contestId) + p.index) &&
    p.contestId != null &&
    !isSpecialProblem(p)
  );

  if (bottomTags.size > 0) {
    const priorityEligible = eligible.filter(p => p.tags && p.tags.some(t => bottomTags.has(t)));
    if (priorityEligible.length > 0) eligible = priorityEligible;
  }

  if (eligible.length === 0) {
    return findMatchmakingProblemWidened(problems, userElo, excluded, attempt + 1, bottomTags);
  }

  return selectBiasedProblem(eligible);
}

async function runMatchmaking() {
  setLoading(true);
  
  const settings = await window.Storage.getSettings();
  const userElo = settings.cpElo ?? 1500;
  
  const problem = await findMatchmakingProblem(userElo);
  
  if (!problem) {
    showError("No unsolved problems found in your range. Try solving more problems or check your solve history sync.");
    setLoading(false);
    return;
  }
  
  currentMatchedProblem = problem;
  
  // Render details
  const rank = window.Elo.getRank(userElo);
  document.getElementById('rank-badge').innerHTML = `
    ${window.Elo.RANKS.find(r => r.name === rank.name).emblem || ''}
    <div class="rank-name" style="color: ${rank.color}; text-shadow: 0 0 10px ${rank.glow}">${rank.name.toUpperCase()}</div>
  `;
  
  // Actually we need the emblem svg, but let's just use text if we don't have it imported easily.
  // Wait, RANKS in elo.js doesn't have emblem svg (it's in dashboard.js). We will just use text.
  document.getElementById('rank-badge').innerHTML = `
    <div class="rank-name" style="color: ${rank.color}; text-shadow: 0 0 10px ${rank.glow}; font-size: 24px; padding: 20px;">${rank.name.toUpperCase()}</div>
  `;

  document.getElementById('problem-rating').innerText = problem.rating || 'N/A';
  document.getElementById('problem-contest').innerText = `Contest ${problem.contestId}`;
  document.getElementById('problem-index').innerText = problem.index;
  
  const allSessions = await window.Storage.getSessions();
  const problemId = String(problem.contestId) + problem.index;
  const problemElo = window.Elo.computeProblemElo(problem.rating, allSessions, problemId);
  
  const expected = 1 / (1 + Math.pow(10, (problemElo - userElo) / 800)); // Using our updated 800 denominator
  
  document.getElementById('user-elo').innerText = userElo;
  document.getElementById('prob-elo').innerText = problemElo;
  document.getElementById('expected-score').innerText = expected.toFixed(2);
  
  setLoading(false);
  document.getElementById('match-card').style.display = 'flex';
  document.getElementById('controls').style.display = 'block';

  // Trigger Valorant Match Found Animation
  const overlay = document.getElementById('match-overlay');
  if (overlay) {
    overlay.classList.remove('active');
    // small delay to force reflow
    setTimeout(() => {
      overlay.classList.add('active');
    }, 10);
  }
}

async function handleReroll() {
  if (rerollCount >= MAX_REROLLS || !currentMatchedProblem) return;
  
  const problemId = String(currentMatchedProblem.contestId) + currentMatchedProblem.index;
  await window.Storage.appendMatchedProblemId(problemId);
  
  rerollCount++;
  
  if (rerollCount >= MAX_REROLLS) {
    document.getElementById('btn-reroll').disabled = true;
    document.getElementById('btn-reroll').innerText = "Re-roll limit reached";
  }
  
  document.getElementById('match-card').style.display = 'none';
  document.getElementById('controls').style.display = 'none';
  await runMatchmaking();
}

async function handleStartSession() {
  if (!currentMatchedProblem) return;
  
  const problemId = String(currentMatchedProblem.contestId) + currentMatchedProblem.index;
  await window.Storage.appendMatchedProblemId(problemId);
  
  const sessionId = "session_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
  const session = {
    sessionId,
    problemId,
    problemName: currentMatchedProblem.name,
    problemRating: currentMatchedProblem.rating || null,
    problemTags: currentMatchedProblem.tags || [],
    url: `https://codeforces.com/contest/${currentMatchedProblem.contestId}/problem/${currentMatchedProblem.index}`,
    startedAt: Date.now(),
    endedAt: null,
    mode: "practice",
    status: "in_progress",
    attempts: [
      {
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
      }
    ],
    hintUsed: false,
    editorialOpened: false,
    editorialOpenedAt: null,
    submissions: []
  };
  
  await window.Storage.setActiveSession(session);
  window.location.href = session.url;
}

function setLoading(isLoading) {
  document.getElementById('loading').style.display = isLoading ? 'flex' : 'none';
  if (isLoading) {
    document.getElementById('error-state').style.display = 'none';
  }
}

function showError(msg) {
  document.getElementById('error-state').innerText = msg;
  document.getElementById('error-state').style.display = 'block';
}
