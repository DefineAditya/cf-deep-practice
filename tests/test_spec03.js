const assert = require('assert');
const Ledger = require('../utils/ledger.js');

console.log('Running Spec 03 Acceptance Tests...');

// Helper to create items from cumulative minutes
function fromCumMin(mins, rating = 1500) {
  return mins.map((m, i) => ({
    index: String.fromCharCode(65 + i),
    rating,
    relativeTimeSeconds: m * 60,
    nonOkBefore: 0
  }));
}

// T1: Cumulative solve times [6, 18, 40, 74, 111], duration 135
// Expected incremental [6, 12, 22, 34, 37], unused 24
{
  const items = fromCumMin([6, 18, 40, 74, 111]);
  const res = Ledger.computeContestProblemTimes(items, 135 * 60);
  const inc = res.solved.map(s => s.incrementalMin);
  assert.deepStrictEqual(inc, [6, 12, 22, 34, 37], 'T1 incremental');
  assert.strictEqual(res.unusedMin, 24, 'T1 unused');
  console.log('✓ T1 passed');
}

// T2: Cumulative [8, 14, 23, 39, 82] -> incremental [8, 6, 9, 16, 43]
{
  const items = fromCumMin([8, 14, 23, 39, 82]);
  const res = Ledger.computeContestProblemTimes(items, 120 * 60);
  const inc = res.solved.map(s => s.incrementalMin);
  assert.deepStrictEqual(inc, [8, 6, 9, 16, 43], 'T2 incremental');
  console.log('✓ T2 passed');
}

// T3: Cumulative [5, 14, 24, 38, 53] -> incremental [5, 9, 10, 14, 15]
{
  const items = fromCumMin([5, 14, 24, 38, 53]);
  const res = Ledger.computeContestProblemTimes(items, 120 * 60);
  const inc = res.solved.map(s => s.incrementalMin);
  assert.deepStrictEqual(inc, [5, 9, 10, 14, 15], 'T3 incremental');
  console.log('✓ T3 passed');
}

// T4: Out-of-order input [40, 6, 18] -> sorted first, incremental [6, 12, 22]
{
  const items = [
    { index: 'C', rating: 1500, relativeTimeSeconds: 40 * 60 },
    { index: 'A', rating: 1500, relativeTimeSeconds: 6 * 60 },
    { index: 'B', rating: 1500, relativeTimeSeconds: 18 * 60 }
  ];
  const res = Ledger.computeContestProblemTimes(items, 120 * 60);
  const inc = res.solved.map(s => s.incrementalMin);
  assert.deepStrictEqual(inc, [6, 12, 22], 'T4 incremental sorted');
  assert.deepStrictEqual(res.solved.map(s => s.index), ['A', 'B', 'C'], 'T4 order');
  console.log('✓ T4 passed');
}

// T5: Practice-mode submission to the same problem after the contest -> ignored (PRACTICE)
{
  const subs = [
    { author: { participantType: 'CONTESTANT' }, problem: { index: 'A', rating: 1200 }, verdict: 'OK', relativeTimeSeconds: 600 },
    { author: { participantType: 'PRACTICE' }, problem: { index: 'B', rating: 1400 }, verdict: 'OK', relativeTimeSeconds: 9000 }
  ];
  const parsed = Ledger.parseContestSubmissions(subs, { id: 1000, name: 'Round', durationSeconds: 7200 }, null, null);
  assert.strictEqual(parsed.solved.length, 1, 'T5 solved length only 1 (contestant)');
  assert.strictEqual(parsed.solved[0].index, 'A', 'T5 solved index');
  console.log('✓ T5 passed');
}

// T6: Bucket with 2 contest samples, 5 practice samples -> no ratio shown (requires n >= 3 on both sides)
{
  const contests = [
    { solved: [{ index: 'A', rating: 1500, incrementalMin: 20 }] },
    { solved: [{ index: 'A', rating: 1520, incrementalMin: 25 }] }
  ];
  const practice = [
    { problemRating: 1500, status: 'ac', activeMs: 10 * 60000 },
    { problemRating: 1510, status: 'ac', activeMs: 12 * 60000 },
    { problemRating: 1490, status: 'ac', activeMs: 15 * 60000 },
    { problemRating: 1500, status: 'ac', activeMs: 11 * 60000 },
    { problemRating: 1540, status: 'ac', activeMs: 13 * 60000 }
  ];
  const ratios = Ledger.computeContestVsPracticeRatios(contests, practice);
  const b1500 = ratios.find(r => r.bucket === 1500);
  assert(b1500, 'T6 bucket 1500 exists');
  assert.strictEqual(b1500.ratio, null, 'T6 ratio is null when n < 3');
  console.log('✓ T6 passed');
}

// T7: Bucket with contestMed = 24, practiceMed = 14 -> ratio 1.71, flagged
{
  const contests = [
    { solved: [{ index: 'A', rating: 1600, incrementalMin: 20 }] },
    { solved: [{ index: 'B', rating: 1600, incrementalMin: 24 }] },
    { solved: [{ index: 'C', rating: 1600, incrementalMin: 28 }] }
  ];
  const practice = [
    { problemRating: 1600, status: 'ac', activeMs: 12 * 60000 },
    { problemRating: 1600, status: 'ac', activeMs: 14 * 60000 },
    { problemRating: 1600, status: 'ac', activeMs: 16 * 60000 }
  ];
  const ratios = Ledger.computeContestVsPracticeRatios(contests, practice);
  const b1600 = ratios.find(r => r.bucket === 1600);
  assert(b1600, 'T7 bucket 1600 exists');
  assert.strictEqual(b1600.contestMed, 24, 'T7 contestMed');
  assert.strictEqual(b1600.practiceMed, 14, 'T7 practiceMed');
  assert.strictEqual(b1600.ratio, 1.71, 'T7 ratio');
  assert.strictEqual(b1600.flagged, true, 'T7 flagged');
  console.log('✓ T7 passed');
}

// T8: Contest present in user.status but not in user.rating -> row with rated: false
{
  const subs = [
    { author: { participantType: 'CONTESTANT' }, problem: { index: 'A', rating: 1000 }, verdict: 'OK', relativeTimeSeconds: 600 }
  ];
  const parsed = Ledger.parseContestSubmissions(subs, { id: 9999, name: 'Unrated Round', durationSeconds: 7200 }, null, null);
  assert.strictEqual(parsed.rated, false, 'T8 rated false');
  assert.strictEqual(parsed.rank, null, 'T8 rank null');
  console.log('✓ T8 passed');
}

// T9: Problem rating missing, later available -> row updated with rating
{
  const subs = [
    { author: { participantType: 'CONTESTANT' }, problem: { index: 'A', rating: undefined }, verdict: 'OK', relativeTimeSeconds: 600 }
  ];
  const initial = Ledger.parseContestSubmissions(subs, { id: 1000, name: 'Round', durationSeconds: 7200 }, null, {});
  assert.strictEqual(initial.solved[0].rating, null, 'T9 initially null');

  const problemsetMap = { '1000A': { rating: 1300 } };
  const updated = Ledger.parseContestSubmissions(subs, { id: 1000, name: 'Round', durationSeconds: 7200 }, null, problemsetMap);
  assert.strictEqual(updated.solved[0].rating, 1300, 'T9 updated rating');
  console.log('✓ T9 passed');
}

console.log('All Spec 03 acceptance tests passed successfully!');
