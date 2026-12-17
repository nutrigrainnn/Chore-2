import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missionPoints, earnedPoints, isRaidable } from '../src/core/points.js';
import { weeklyTotals, ranking, hasCatchUp, weekWinners } from '../src/core/scores.js';
import { weekKey, prevWeekKey, daysLeftInWeek, HOUR } from '../src/core/time.js';
import { CONFIG } from '../src/config.js';

test('points are effort × dread, in single digits', () => {
  assert.equal(missionPoints('S', 1), 1);
  assert.equal(missionPoints('M', 2), 4);
  assert.equal(missionPoints('L', 3), 9);
  for (const e of Object.keys(CONFIG.points.effort)) for (let d = 1; d <= 3; d++) assert.ok(missionPoints(e, d) <= 20);
});

test('bad effort or dread is rejected', () => {
  assert.throws(() => missionPoints('XL', 1));
  assert.throws(() => missionPoints('S', 0));
  assert.throws(() => missionPoints('S', 1.5));
});

test('bonuses are listed separately', () => {
  const m = { effort: 'M', dread: 2, passedBy: 'sam' };
  const r = earnedPoints({ mission: m, raided: true, catchUp: true });
  assert.deepEqual(r.parts.map(p => p.type), ['base', 'catch-up', 'raid', 'pass']);
  assert.equal(r.total, 4 + 2 + CONFIG.points.raidBonus + CONFIG.points.passBonus);
});

test('missions become raidable after the configured wait', () => {
  const t0 = Date.UTC(2026, 11, 14);
  const m = { status: 'open', openedAt: t0 };
  assert.equal(isRaidable(m, t0 + (CONFIG.points.raidAfterHours - 1) * HOUR), false);
  assert.equal(isRaidable(m, t0 + CONFIG.points.raidAfterHours * HOUR), true);
  assert.equal(isRaidable({ ...m, status: 'claimed' }, t0 + 100 * HOUR), false);
});

test('weeks start on Monday, local time', () => {
  // Wednesday 16 Dec 2026, Auckland
  const wed = new Date(2026, 11, 16, 15).getTime();
  assert.equal(weekKey(wed), '2026-12-14');
  assert.equal(weekKey(new Date(2026, 11, 13, 23, 59).getTime()), '2026-12-07');
  assert.equal(weekKey(new Date(2026, 11, 14, 0, 0).getTime()), '2026-12-14');
  assert.equal(prevWeekKey('2026-12-14'), '2026-12-07');
  assert.equal(prevWeekKey('2027-01-04'), '2026-12-28');
  assert.equal(daysLeftInWeek(wed), 5);
});

test('weekly totals come only from that week in the ledger', () => {
  const ledger = [
    { uid: 'a', points: 4, weekKey: 'W1' }, { uid: 'a', points: 3, weekKey: 'W0' },
    { uid: 'b', points: 6, weekKey: 'W1' }, { uid: 'b', points: -2, weekKey: 'W1' },
    { uid: 'gone', points: 50, weekKey: 'W1' },
  ];
  assert.deepEqual(weeklyTotals(ledger, 'W1', ['a', 'b']), { a: 4, b: 4 });
});

test('ties share a rank', () => {
  const r = ranking({ a: 5, b: 9, c: 5 });
  assert.deepEqual(r.map(x => [x.uid, x.rank]), [['b', 1], ['a', 2], ['c', 2]]);
});

test('catch-up goes to whoever is last and far enough behind', () => {
  assert.equal(hasCatchUp('c', { a: 20, b: 18, c: 3 }), true);
  assert.equal(hasCatchUp('c', { a: 6, c: 3 }), false);
  assert.equal(hasCatchUp('a', { a: 20, c: 3 }), false);
  assert.equal(hasCatchUp('solo', { solo: 0 }), false);
});

test('week winners: top score wins, draws share, no points means no winner', () => {
  assert.deepEqual(weekWinners({ a: 10, b: 7 }), ['a']);
  assert.deepEqual(weekWinners({ a: 10, b: 10, c: 2 }), ['a', 'b']);
  assert.deepEqual(weekWinners({ a: 0, b: 0 }), []);
});

test('a solo player wins by beating last week', () => {
  assert.deepEqual(weekWinners({ me: 12 }, { me: 10 }), ['me']);
  assert.deepEqual(weekWinners({ me: 10 }, { me: 10 }), []);
  assert.deepEqual(weekWinners({ me: 3 }, {}), ['me']);
});
