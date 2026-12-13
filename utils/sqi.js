function getPersonalBaseline(sessions, problemRating) {
  if (!problemRating) return { baseline: null, confidence: "none" };

  const targetRating = Math.round(problemRating / 100) * 100;
  const band = sessions.filter(s =>
    s.status === "ac" &&
    s.sqi >= 60 &&
    s.problemRating !== null &&
    Math.abs(s.problemRating - targetRating) <= 100
  );

  if (band.length < 5) {
    const allClean = sessions.filter(s => s.status === "ac" && s.sqi >= 60);
    if (allClean.length < 3) return { baseline: null, confidence: "none" };

    const sortedSessions = allClean.sort((a, b) => (a.endedAt - a.startedAt) - (b.endedAt - b.startedAt));
    const medianSession = sortedSessions[Math.floor(sortedSessions.length / 2)];
    const medianTime = medianSession.endedAt - medianSession.startedAt;
    const medianRating = medianSession.problemRating || problemRating;
    
    const ratingDiff = problemRating - medianRating;
    const normalizedBaseline = medianTime * Math.pow(2, ratingDiff / 400);

    return { baseline: normalizedBaseline, confidence: "low" };
  }

  const times = band.map(s => s.endedAt - s.startedAt).sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  return { baseline: median, confidence: band.length >= 10 ? "high" : "medium" };
}

function computeSpeedScore(solveTime, baseline) {
  if (!baseline) return { score: 0, label: "no baseline" };
  const ratio = solveTime / baseline;
  const score = Math.max(0, Math.min(1, 1 - (ratio - 0.5) / 1.5));
  return { score, label: null };
}

function computeSQI(session, allPriorSessions) {
  if (session.status === "abandoned") {
    return {
      sqi: 0,
      speedConfidence: "none",
      components: { speedScore: 0, independenceScore: 0, logicScore: 0, implScore: 0 }
    };
  }

  const { baseline, confidence } = getPersonalBaseline(allPriorSessions, session.problemRating);
  const solveTime = session.endedAt - session.startedAt;
  const { score: speedScore } = computeSpeedScore(solveTime, baseline);

  const weights = session.mode === "contest" 
    ? { speed: 0.55, independence: 0, logic: 0.15, implementation: 0.30 }
    : { speed: 0.55, independence: 0.15, logic: 0.15, implementation: 0.15 };

  let independenceScore;
  if (session.status === "gave_up" && session.editorialOpened) {
    independenceScore = 0.0;
  } else if (session.editorialOpened) {
    independenceScore = 0.3;
  } else if (session.hintUsed) {
    independenceScore = 0.7;
  } else {
    independenceScore = 1.0;
  }

  const phase1Attempts = session.attempts.length;
  let logicScore = Math.max(0.1, 1 - (phase1Attempts - 1) * 0.3);

  const waCount = session.submissions ? session.submissions.filter(s => s.verdict !== "OK").length : 0;
  
  const phase1TotalDuration = session.attempts.reduce((acc, a) => acc + (a.phase1Duration || 0), 0);
  const phase2TotalDuration = session.attempts.reduce((acc, a) => acc + (a.phase2Duration || 0), 0);
  if (phase2TotalDuration > (2 * phase1TotalDuration) && waCount > 0 && phase1TotalDuration > 30) {
    logicScore *= 0.5;
    session.falseProof = true;
  }

  const implScore = Math.max(0, 1 - waCount * 0.2);

  const raw = (
    weights.speed          * speedScore +
    weights.independence   * independenceScore +
    weights.logic          * logicScore +
    weights.implementation * implScore
  ) * 100;

  if (session.status !== "ac") {
    return {
      sqi: Math.round(Math.min(raw, 20) * 10) / 10,
      speedConfidence: confidence,
      components: { speedScore, independenceScore, logicScore, implScore }
    };
  }

  return {
    sqi: Math.round(raw * 10) / 10,
    speedConfidence: confidence,
    components: { speedScore, independenceScore, logicScore, implScore }
  };
}

function getSQIGrade(sqi) {
  if (sqi >= 90) return { grade: "S",  label: "God Tier",      color: "#FFD700" };
  if (sqi >= 80) return { grade: "A",  label: "Sharp",         color: "#00FF88" };
  if (sqi >= 70) return { grade: "B",  label: "Solid",         color: "#00D4FF" };
  if (sqi >= 60) return { grade: "C",  label: "Functional",    color: "#A855F7" };
  if (sqi >= 40) return { grade: "D",  label: "Messy",         color: "#FF8C00" };
  return              { grade: "F",  label: "Loss",            color: "#FF4444" };
}

if (typeof self !== 'undefined') {
  self.SQI = { getPersonalBaseline, computeSpeedScore, computeSQI, getSQIGrade };
  self.computeSQI = computeSQI; // fallback backwards compat if needed
}
if (typeof window !== 'undefined') {
  window.SQI = { getPersonalBaseline, computeSpeedScore, computeSQI, getSQIGrade };
  window.computeSQI = computeSQI;
}
