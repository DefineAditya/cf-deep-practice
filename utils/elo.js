function computeProblemElo(cfRating, allPriorSessions, problemId) {
  if (!cfRating) return 1500;

  let problemElo = cfRating;
  const targetRating = Math.round(cfRating / 100) * 100;

  const band = allPriorSessions.filter(s =>
    s.status === "ac" &&
    s.problemRating !== null &&
    Math.abs(s.problemRating - targetRating) <= 100
  );

  if (band.length >= 5) {
    const avgSQI = band.reduce((sum, s) => sum + s.sqi, 0) / band.length;
    if (avgSQI < 60)  problemElo += 50;
    if (avgSQI > 80)  problemElo -= 100;
  }

  return problemElo;
}

function getActualScore(sqi) {
  // Continuous mapping for fair UX (no massive jumps for 0.1 SQI difference)
  if (sqi >= 90) return 1.0;
  if (sqi >= 75) return 0.75 + ((sqi - 75) / 15) * 0.25; // 0.75 to 1.0
  if (sqi >= 60) return 0.50 + ((sqi - 60) / 15) * 0.25; // 0.50 to 0.75
  if (sqi >= 40) return 0.25 + ((sqi - 40) / 20) * 0.25; // 0.25 to 0.50
  return (Math.max(0, sqi) / 40) * 0.25;                 // 0.00 to 0.25
}

function getKFactor(totalSessions, streakMultiplier, mode) {
  let K;
  if (mode === "contest") {
    K = 32;
  } else {
    K = 16;
  }
  return K * streakMultiplier;
}

function getStreakMultiplier(eloStreak) {
  if (eloStreak >= 10) return 1.50;
  if (eloStreak >= 6)  return 1.35;
  if (eloStreak >= 3)  return 1.20;
  return 1.0;
}

function computeEloDelta(userElo, problemElo, actualScore, K, sqi) {
  const expected = 1 / (1 + Math.pow(10, (problemElo - userElo) / 1200));
  let delta = K * (actualScore - expected);
  
  // Punish only actual failures (Messy/Gave up), not just "won, but by less than expected"
  if (delta < 0 && sqi < 60) {
    delta *= 1.4; // Thrilling & punishing death spiral for poor performance
  }
  
  return {
    delta: Math.round(delta),
    expected: Math.round(expected * 100) / 100
  };
}

function updateStreak(settings, session) {
  const sessionDate = new Date(session.startedAt).toISOString().split('T')[0];
  const lastDate = settings.eloStreakLastDate;
  const qualifies = session.actualScore >= 0.75;

  if (!qualifies) {
    return { ...settings, eloStreak: 0 };
  }

  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0];

  if (lastDate === sessionDate) {
    return settings;
  } else if (lastDate === yesterday || lastDate === twoDaysAgo) {
    return { ...settings, eloStreak: (settings.eloStreak || 0) + 1, eloStreakLastDate: sessionDate };
  } else {
    return { ...settings, eloStreak: 1, eloStreakLastDate: sessionDate };
  }
}

async function processSessionElo(session, allPriorSessions) {
  // requires window.Storage or self.Storage
  const Storage = typeof window !== 'undefined' ? window.Storage : self.Storage;
  const settings = await Storage.getSettings();

  const userElo = settings.cpElo ?? 1500;
  const totalSessions = settings.totalSessions || 0;
  const streak = settings.eloStreak || 0;

  const problemElo = computeProblemElo(session.problemRating, allPriorSessions, session.problemId);
  const actualScore = getActualScore(session.sqi);
  const streakMultiplier = getStreakMultiplier(streak);
  const K = getKFactor(totalSessions, streakMultiplier, session.mode);
  const { delta: computedDelta, expected } = computeEloDelta(userElo, problemElo, actualScore, K, session.sqi);

  let delta = computedDelta;
  let newElo = Math.max(800, userElo + delta);

  // Placement Phase: First 10 games are unrated, just gathering baselines
  if (totalSessions < 10) {
    delta = 0;
    newElo = userElo;
  }

  session.eloBeforeSession = userElo;
  session.eloAfterSession = newElo;
  session.eloDelta = delta;
  session.problemElo = problemElo;
  session.expectedScore = expected;
  session.actualScore = actualScore;

  const updatedSettings = updateStreak(
    { ...settings, cpElo: newElo, totalSessions: totalSessions + 1 },
    session
  );
  await Storage.saveSettings(updatedSettings);

  return session;
}

const RANKS = [
  { name: "Iron",       minElo: 0,    maxElo: 1499, color: "#8B8B8B", glow: "#555555" },
  { name: "Bronze",     minElo: 1500, maxElo: 1599, color: "#CD7F32", glow: "#8B4500" },
  { name: "Silver",     minElo: 1600, maxElo: 1749, color: "#C0C0C0", glow: "#888888" },
  { name: "Gold",       minElo: 1750, maxElo: 1949, color: "#FFD700", glow: "#B8860B" },
  { name: "Platinum",   minElo: 1950, maxElo: 2199, color: "#4ECDC4", glow: "#00A99D" },
  { name: "Diamond",    minElo: 2200, maxElo: 2449, color: "#A855F7", glow: "#7C3AED" },
  { name: "Ascendant",  minElo: 2450, maxElo: 2699, color: "#22C55E", glow: "#15803D" },
  { name: "Immortal",   minElo: 2700, maxElo: 2999, color: "#EF4444", glow: "#B91C1C" },
  { name: "Radiant",    minElo: 3000, maxElo: Infinity, color: "#FFD700", glow: "#FF8C00", animated: true }
];

function getRank(elo) {
  return RANKS.find(r => elo >= r.minElo && elo <= r.maxElo);
}

function getRankProgress(elo) {
  const rank = getRank(elo);
  if (rank.name === "Radiant") return 100;
  const progress = ((elo - rank.minElo) / (rank.maxElo - rank.minElo + 1)) * 100;
  return Math.round(progress);
}

if (typeof self !== 'undefined') {
  self.Elo = {
    computeProblemElo, getActualScore, getKFactor, getStreakMultiplier,
    computeEloDelta, updateStreak, processSessionElo, RANKS, getRank, getRankProgress
  };
}
if (typeof window !== 'undefined') {
  window.Elo = {
    computeProblemElo, getActualScore, getKFactor, getStreakMultiplier,
    computeEloDelta, updateStreak, processSessionElo, RANKS, getRank, getRankProgress
  };
}
