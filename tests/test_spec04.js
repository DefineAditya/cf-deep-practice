const assert = require('assert');
const Revisit = require('../utils/revisit.js');
const Cold = require('../utils/cold.js');

const DAY = 86400000;
const HOUR = 3600000;

console.log('Running Spec 04 Acceptance Tests...');

// Reference: Day 10, 12:00
const now = 10 * DAY + 12 * HOUR;

// T1: Item with dueAt = Day 10, 18:00 -> status upcoming, badge unchanged
{
  const item = { problemId: '1000A', dueAt: 10 * DAY + 18 * HOUR };
  const st = Revisit.getItemStatus(item, now);
  assert.strictEqual(st.status, 'upcoming', 'T1 status');
  const badge = Revisit.computeBadgeState([item], now);
  assert.strictEqual(badge.text, '', 'T1 badge text');
  console.log('✓ T1 passed');
}

// T2: Item with dueAt = Day 10, 09:00 -> due, badge "1", amber (#F59E0B)
{
  const item = { problemId: '1000A', dueAt: 10 * DAY + 9 * HOUR };
  const st = Revisit.getItemStatus(item, now);
  assert.strictEqual(st.status, 'due', 'T2 status');
  assert.strictEqual(st.lateDays, 0, 'T2 lateDays');
  const badge = Revisit.computeBadgeState([item], now);
  assert.strictEqual(badge.text, '1', 'T2 badge text');
  assert.strictEqual(badge.color, '#F59E0B', 'T2 badge color');
  console.log('✓ T2 passed');
}

// T3: Item with dueAt = Day 8, 12:00 -> late days 2, late, orange (#FF8C00)
{
  const item = { problemId: '1000A', dueAt: 8 * DAY + 12 * HOUR };
  const st = Revisit.getItemStatus(item, now);
  assert.strictEqual(st.status, 'late', 'T3 status');
  assert.strictEqual(st.lateDays, 2, 'T3 lateDays');
  const badge = Revisit.computeBadgeState([item], now);
  assert.strictEqual(badge.text, '1', 'T3 badge text');
  assert.strictEqual(badge.color, '#FF8C00', 'T3 badge color');
  console.log('✓ T3 passed');
}

// T4: Item with dueAt = Day 5, 12:00 -> late days 5, overdue, red (#EF4444)
{
  const item = { problemId: '1000A', dueAt: 5 * DAY + 12 * HOUR };
  const st = Revisit.getItemStatus(item, now);
  assert.strictEqual(st.status, 'overdue', 'T4 status');
  assert.strictEqual(st.lateDays, 5, 'T4 lateDays');
  const badge = Revisit.computeBadgeState([item], now);
  assert.strictEqual(badge.text, '1', 'T4 badge text');
  assert.strictEqual(badge.color, '#EF4444', 'T4 badge color');
  console.log('✓ T4 passed');
}

// T5: 12 due items -> badge text "9+"
{
  const queue = [];
  for (let i = 0; i < 12; i++) {
    queue.push({ problemId: `1000${i}`, dueAt: 10 * DAY + 9 * HOUR });
  }
  const badge = Revisit.computeBadgeState(queue, now);
  assert.strictEqual(badge.text, '9+', 'T5 badge text');
  console.log('✓ T5 passed');
}

// T6: No due items -> badge text empty
{
  const queue = [{ problemId: '1000A', dueAt: 11 * DAY }];
  const badge = Revisit.computeBadgeState(queue, now);
  assert.strictEqual(badge.text, '', 'T6 badge text');
  console.log('✓ T6 passed');
}

// T7: Daily notification: sent once; a second revisit_check the same day sends none
{
  const queue = [{ problemId: '1950A', dueAt: 5 * DAY + 12 * HOUR }]; // lateDays = 5
  const notif1 = Revisit.shouldSendNotification(queue, null, now);
  assert.strictEqual(notif1.shouldNotify, true, 'T7 notif1 shouldNotify');
  assert(notif1.notification.message.includes('1950A, 5 days late'), 'T7 notif1 message');

  const todayIso = notif1.todayIso;
  const notif2 = Revisit.shouldSendNotification(queue, todayIso, now + 1000);
  assert.strictEqual(notif2.shouldNotify, false, 'T7 notif2 blocked same day');
  console.log('✓ T7 passed');
}

// T8: Cold re-solve clean (SQI 82) at step 1 -> advances to step 2, dueAt = now + 14 d
{
  const queue = [{ problemId: '1950A', stepIndex: 1, dueAt: now - DAY }];
  const updated = Revisit.processRevisitAC(queue, '1950A', 82, false, [3, 7, 14], now);
  assert.strictEqual(updated.length, 1, 'T8 length');
  assert.strictEqual(updated[0].stepIndex, 2, 'T8 stepIndex');
  assert.strictEqual(updated[0].dueAt, now + 14 * DAY, 'T8 dueAt');
  console.log('✓ T8 passed');
}

// T9: Cold re-solve SQI 64 -> resets to step 0 (+3 d)
{
  const queue = [{ problemId: '1950A', stepIndex: 1, dueAt: now - DAY }];
  const updated = Revisit.processRevisitAC(queue, '1950A', 64, false, [3, 7, 14], now);
  assert.strictEqual(updated.length, 1, 'T9 length');
  assert.strictEqual(updated[0].stepIndex, 0, 'T9 stepIndex');
  assert.strictEqual(updated[0].dueAt, now + 3 * DAY, 'T9 dueAt');
  console.log('✓ T9 passed');
}

// T10: Clean re-solve at the final (+14 d) step (stepIndex 2) -> item removed
{
  const queue = [{ problemId: '1950A', stepIndex: 2, dueAt: now - DAY }];
  const updated = Revisit.processRevisitAC(queue, '1950A', 80, false, [3, 7, 14], now);
  assert.strictEqual(updated.length, 0, 'T10 length item removed');
  console.log('✓ T10 passed');
}

// T11: isRevisit session AC -> never counts as cold-zone (spec 01), counts toward L4 if cold and in time
{
  const session = {
    mode: 'practice',
    status: 'ac',
    hintUsed: false,
    editorialOpened: false,
    unseenAtStart: true,
    isRevisit: true, // Marked as revisit
    problemRating: 1700,
    refRatingAtStart: 1568,
    activeMs: 40 * 60000
  };
  const cfg = { coldBandLow: 100, coldBandHigh: 200, coldTimeCapMin: 45 };
  assert.strictEqual(Cold.isCold(session, cfg), false, 'T11 isCold false for isRevisit');
  assert.strictEqual(Cold.isColdZone(session, cfg), false, 'T11 isColdZone false for isRevisit');
  console.log('✓ T11 passed');
}

console.log('All Spec 04 acceptance tests passed successfully!');
