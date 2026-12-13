const assert = require('assert');
const Cold = require('../utils/cold.js');

const MIN = 60000;
const cfg = {
  coldBandLow: 100,
  coldBandHigh: 200,
  coldTimeCapMin: 45,
  coldWeeklyTarget: 4
};
const R_ref = 1568; // Rounded to nearest 100 -> 1600. Band [R_ref + 100, R_ref + 200] is [1700, 1800]

console.log('Running Spec 01 Acceptance Tests...');

// T1: Rating 1700, AC, no hints, unseen, 40 min, practice -> cz
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1700,
    refRatingAtStart: R_ref,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'cz', 'T1');
  console.log('✓ T1 passed');
}

// T2: Same as T1 but tag hint used -> aided_in_band
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: true,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1700,
    refRatingAtStart: R_ref,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'aided_in_band', 'T2');
  console.log('✓ T2 passed');
}

// T3: Same as T1 but 50 min -> cold_slow
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1700,
    refRatingAtStart: R_ref,
    activeMs: 50 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'cold_slow', 'T3');
  console.log('✓ T3 passed');
}

// T4: Rating 1600 (below rounded band [1700, 1800]), otherwise like T1 -> below_band
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1600,
    refRatingAtStart: R_ref,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'below_band', 'T4');
  console.log('✓ T4 passed');
}

// T5: Rating 1700 (lower bound of rounded band [1700, 1800]) -> cz
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1700,
    refRatingAtStart: R_ref,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'cz', 'T5');
  console.log('✓ T5 passed');
}

// T6: Rating 1800 (upper bound of rounded band [1700, 1800]) -> cz
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1800,
    refRatingAtStart: R_ref,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'cz', 'T6');
  console.log('✓ T6 passed');
}

// T7: Rating 1900, unaided (above rounded band [1700, 1800]) -> above_band
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1900,
    refRatingAtStart: R_ref,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'above_band', 'T7');
  console.log('✓ T7 passed');
}

// T8: Learning mode, otherwise like T1 -> not counted
{
  const s = {
    mode: 'learning',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1700,
    refRatingAtStart: R_ref,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.isCold(s, cfg), false, 'T8 isCold');
  assert.strictEqual(Cold.bucket(s, cfg), 'not_counted', 'T8 bucket');
  console.log('✓ T8 passed');
}

// T9: Problem abandoned in earlier session, now AC -> unseenAtStart = false, so aided_in_band
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: false,
    problemRating: 1700,
    refRatingAtStart: R_ref,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'aided_in_band', 'T9');
  console.log('✓ T9 passed');
}

// T10: R_ref changes to 1600 after the session -> unchanged, uses 1568 (since refRatingAtStart is stored)
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: 1700,
    refRatingAtStart: 1568, // Stored
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.bucket(s, cfg), 'cz', 'T10');
  console.log('✓ T10 passed');
}

// T11: Problem rating null -> not eligible
{
  const s = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    problemRating: null,
    refRatingAtStart: 1568,
    activeMs: 40 * MIN
  };
  assert.strictEqual(Cold.isCold(s, cfg), false, 'T11');
  console.log('✓ T11 passed');
}

// T12: 3 cold (2 fast, 2 notes) for tag "dp" -> level 3
{
  const sessions = [
    { mode: 'practice', status: 'ac', hintUsed: false, editorialOpened: false, unseenAtStart: true, problemRating: 1700, refRatingAtStart: 1568, activeMs: 30 * MIN, ideaNote: 'State: dp[i][j] representing max subset' },
    { mode: 'practice', status: 'ac', hintUsed: false, editorialOpened: false, unseenAtStart: true, problemRating: 1700, refRatingAtStart: 1568, activeMs: 40 * MIN, ideaNote: 'Bitmask transitions from submasks' },
    { mode: 'practice', status: 'ac', hintUsed: false, editorialOpened: false, unseenAtStart: true, problemRating: 1700, refRatingAtStart: 1568, activeMs: 50 * MIN, ideaNote: '' }
  ];
  assert.strictEqual(Cold.tagLevel(sessions, cfg, false), 3, 'T12');
  console.log('✓ T12 passed');
}

// T13: T12 plus a cold revisit 14+ days after the third solve -> level 4
{
  const sessions = [
    { mode: 'practice', status: 'ac', hintUsed: false, editorialOpened: false, unseenAtStart: true, problemRating: 1700, refRatingAtStart: 1568, activeMs: 30 * MIN, ideaNote: 'State: dp[i][j] representing max subset' },
    { mode: 'practice', status: 'ac', hintUsed: false, editorialOpened: false, unseenAtStart: true, problemRating: 1700, refRatingAtStart: 1568, activeMs: 40 * MIN, ideaNote: 'Bitmask transitions from submasks' },
    { mode: 'practice', status: 'ac', hintUsed: false, editorialOpened: false, unseenAtStart: true, problemRating: 1700, refRatingAtStart: 1568, activeMs: 50 * MIN, ideaNote: '' }
  ];
  assert.strictEqual(Cold.tagLevel(sessions, cfg, true), 4, 'T13');
  console.log('✓ T13 passed');
}

// T14: Tag with only a Learning-mode session -> level 1
{
  const sessions = [
    { mode: 'learning', status: 'ac', hintUsed: false, editorialOpened: true, unseenAtStart: true, problemRating: 1700, refRatingAtStart: 1568, activeMs: 40 * MIN }
  ];
  assert.strictEqual(Cold.tagLevel(sessions, cfg, false), 1, 'T14');
  console.log('✓ T14 passed');
}

console.log('All Spec 01 acceptance tests passed successfully!');
