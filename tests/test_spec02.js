const assert = require('assert');
const Timing = require('../utils/timing.js');

const MIN = 60000;

console.log('Running Spec 02 Acceptance Tests...');

// Helper: minutes to ms
const m = (mins) => mins * MIN;

// T1: First submit at 22 is WA, AC at 30. p1Start = 0, p2Start = 10
{
  const a = { p1Start: m(0), p2Start: m(10), phase1Correct: true };
  const subs = [
    { t: m(22), verdict: 'WRONG_ANSWER' },
    { t: m(30), verdict: 'OK' }
  ];
  const res = Timing.splitAttempt(a, subs, [], m(30));
  assert.strictEqual(res.think / MIN, 10, 'T1 think');
  assert.strictEqual(res.implement / MIN, 12, 'T1 implement');
  assert.strictEqual(res.debug / MIN, 8, 'T1 debug');
  assert.strictEqual(res.wrongLogic / MIN, 0, 'T1 wrongLogic');
  assert.strictEqual(res.nonOk, 1, 'T1 nonOk');
  assert.strictEqual(res.ce, 0, 'T1 ce');
  console.log('✓ T1 passed');
}

// T2: First submit at 22 is AC
{
  const a = { p1Start: m(0), p2Start: m(10), phase1Correct: true };
  const subs = [{ t: m(22), verdict: 'OK' }];
  const res = Timing.splitAttempt(a, subs, [], m(22));
  assert.strictEqual(res.think / MIN, 10, 'T2 think');
  assert.strictEqual(res.implement / MIN, 12, 'T2 implement');
  assert.strictEqual(res.debug / MIN, 0, 'T2 debug');
  assert.strictEqual(res.wrongLogic / MIN, 0, 'T2 wrongLogic');
  assert.strictEqual(res.nonOk, 0, 'T2 nonOk');
  console.log('✓ T2 passed');
}

// T3: As T1 but paused 24-26
{
  const a = { p1Start: m(0), p2Start: m(10), phase1Correct: true };
  const subs = [
    { t: m(22), verdict: 'WRONG_ANSWER' },
    { t: m(30), verdict: 'OK' }
  ];
  const pauses = [[m(24), m(26)]];
  const res = Timing.splitAttempt(a, subs, pauses, m(30));
  assert.strictEqual(res.think / MIN, 10, 'T3 think');
  assert.strictEqual(res.implement / MIN, 12, 'T3 implement');
  assert.strictEqual(res.debug / MIN, 6, 'T3 debug');
  assert.strictEqual(res.wrongLogic / MIN, 0, 'T3 wrongLogic');
  assert.strictEqual(res.nonOk, 1, 'T3 nonOk');
  console.log('✓ T3 passed');
}

// T4: Two attempts:
// attempt 1 (p2Start 10, marked wrong, ends 20)
// attempt 2 (p1Start 20, p2Start 25, first submit 31 AC)
{
  const session = {
    startedAt: m(0),
    endedAt: m(31),
    activeMs: m(31),
    attempts: [
      { phase1StartedAt: m(0), phase2StartedAt: m(10), phase1Correct: false },
      { phase1StartedAt: m(20), phase2StartedAt: m(25), phase1Correct: true }
    ],
    pausedIntervals: []
  };
  const subs = [
    { t: m(31), verdict: 'OK' }
  ];
  const res = Timing.splitSession(session, subs);
  assert.strictEqual(res.thinkMs / MIN, 15, 'T4 think (10 + 5)');
  assert.strictEqual(res.implementMs / MIN, 6, 'T4 implement (31 - 25)');
  assert.strictEqual(res.debugMs / MIN, 0, 'T4 debug');
  assert.strictEqual(res.wrongLogicMs / MIN, 10, 'T4 wrongLogic (20 - 10)');
  assert.strictEqual(res.nonOkCount, 0, 'T4 nonOk');
  console.log('✓ T4 passed');
}

// T5: No submissions, session ends at 40
{
  const a = { p1Start: m(0), p2Start: m(10), phase1Correct: null };
  const res = Timing.splitAttempt(a, [], [], m(40));
  assert.strictEqual(res.think / MIN, 10, 'T5 think');
  assert.strictEqual(res.implement / MIN, 30, 'T5 implement');
  assert.strictEqual(res.debug / MIN, 0, 'T5 debug');
  assert.strictEqual(res.wrongLogic / MIN, 0, 'T5 wrongLogic');
  assert.strictEqual(res.nonOk, 0, 'T5 nonOk');
  console.log('✓ T5 passed');
}

// T6: First submission 30 s before p2Start -> flag clock_skew, implement 0
{
  const a = { p1Start: m(0), p2Start: m(10), phase1Correct: true };
  const subs = [{ t: m(10) - 30000, verdict: 'OK' }];
  const res = Timing.splitAttempt(a, subs, [], m(10));
  assert.strictEqual(res.implement, 0, 'T6 implement');
  assert(res.flags.includes('clock_skew'), 'T6 clock_skew flag');
  console.log('✓ T6 passed');
}

// T7: First submission 5 min before p2Start -> ignored (belongs to earlier attempt)
{
  const a = { p1Start: m(10), p2Start: m(15), phase1Correct: true };
  const subs = [{ t: m(9), verdict: 'OK' }]; // 6 min before p2Start
  const res = Timing.splitAttempt(a, subs, [], m(25));
  assert.strictEqual(res.implement / MIN, 10, 'T7 implement (no valid subs in attempt)');
  assert.strictEqual(res.debug, 0, 'T7 debug');
  console.log('✓ T7 passed');
}

// T8: CE at 20, WA at 25, AC at 31 (p1Start 0, p2Start 10) -> implement 10, debug 11, ce = 1, nonOk = 1
{
  const a = { p1Start: m(0), p2Start: m(10), phase1Correct: true };
  const subs = [
    { t: m(20), verdict: 'COMPILATION_ERROR' },
    { t: m(25), verdict: 'WRONG_ANSWER' },
    { t: m(31), verdict: 'OK' }
  ];
  const res = Timing.splitAttempt(a, subs, [], m(31));
  assert.strictEqual(res.implement / MIN, 10, 'T8 implement (20 - 10)');
  assert.strictEqual(res.debug / MIN, 11, 'T8 debug (31 - 20)');
  assert.strictEqual(res.ce, 1, 'T8 ce count');
  assert.strictEqual(res.nonOk, 1, 'T8 nonOk count');
  console.log('✓ T8 passed');
}

// T9: Reconcile: think + implement + debug + wrongLogic differ from active time by more than 60 s -> flag reconcile_gap
{
  const session = {
    startedAt: m(0),
    endedAt: m(40),
    activeMs: m(35), // mismatch > 60s
    attempts: [{ phase1StartedAt: m(0), phase2StartedAt: m(10), phase1Correct: null }],
    pausedIntervals: []
  };
  const res = Timing.splitSession(session, []);
  assert(res.timingFlags.includes('reconcile_gap'), 'T9 reconcile_gap flag');
  console.log('✓ T9 passed');
}

console.log('All Spec 02 acceptance tests passed successfully!');
