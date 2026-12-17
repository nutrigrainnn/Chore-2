import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planChore, guessDread, guessEffort } from '../src/core/chore.js';
import {
  validRepeat, nextDueAfter, nextAssignee, favourAction, onCeasefire,
  canCallCeasefire, approvalsNeeded, challengeResult,
} from '../src/core/rules.js';
import { DAY } from '../src/core/time.js';

test('a chore is one mission, with effort and dread guessed', () => {
  const k = planChore('  clean the KITCHEN ');
  assert.equal(k.title, 'Clean the KITCHEN');
  assert.equal(k.steps.length, 1);
  assert.deepEqual(k.steps[0], { title: 'Clean the KITCHEN', effort: 'L', dread: 2 });
  assert.equal(planChore('sort out the tax paperwork').steps[0].dread, 3);
  assert.equal(guessDread('water the plants'), 1);
  assert.equal(guessEffort('take out the bins'), 'S');
  assert.equal(guessEffort('hang the picture'), 'M');
  assert.equal(planChore('   '), null);
});

test('repeat schedules are validated', () => {
  assert.ok(validRepeat(null));
  assert.ok(validRepeat({ every: 1, unit: 'week' }));
  assert.ok(!validRepeat({ every: 0, unit: 'day' }));
  assert.ok(!validRepeat({ every: 2, unit: 'month' }));
});

test('missed repeats skip ahead instead of piling up', () => {
  const due = new Date(2026, 11, 1, 9).getTime();
  const now = new Date(2026, 11, 16, 12).getTime();
  const next = nextDueAfter(due, { every: 1, unit: 'week' }, now);
  assert.equal(new Date(next).getDate(), 22);
  assert.equal(new Date(next).getHours(), 9);
});

test('rotation takes turns and skips anyone on ceasefire', () => {
  const rot = ['a', 'b', 'c'];
  assert.equal(nextAssignee(rot, null, rot), 'a');
  assert.equal(nextAssignee(rot, 'a', rot), 'b');
  assert.equal(nextAssignee(rot, 'c', rot), 'a');
  assert.equal(nextAssignee(rot, 'a', ['a', 'c']), 'c');
  assert.equal(nextAssignee(rot, 'a', []), null);
});

test('favours follow open → taken → done → settled', () => {
  let f = { from: 'a', status: 'open', takenBy: null };
  assert.equal(favourAction(f, 'take', 'a'), null, 'cannot take your own');
  f = { ...f, ...favourAction(f, 'take', 'b') };
  assert.equal(f.status, 'taken');
  assert.equal(favourAction(f, 'done', 'c'), null, 'only the taker finishes');
  f = { ...f, ...favourAction(f, 'done', 'b') };
  assert.equal(favourAction(f, 'settle', 'b'), null, 'only the asker settles');
  f = { ...f, ...favourAction(f, 'settle', 'a') };
  assert.equal(f.status, 'settled');
  assert.equal(favourAction({ from: 'a', status: 'taken', takenBy: 'b' }, 'cancel', 'a'), null);
});

test('ceasefire is limited per four weeks', () => {
  const now = Date.now();
  assert.equal(onCeasefire({ ceasefireUntil: now + DAY }, now), true);
  assert.equal(canCallCeasefire({ ceasefires: [now - 2 * DAY, now - 10 * DAY] }, now).ok, false);
  assert.equal(canCallCeasefire({ ceasefires: [now - 40 * DAY, now - 30 * DAY] }, now).ok, true);
});

test('approvals needed: 2 others, or everyone else in a small household', () => {
  assert.equal(approvalsNeeded(1), 0);
  assert.equal(approvalsNeeded(2), 1);
  assert.equal(approvalsNeeded(3), 2);
  assert.equal(approvalsNeeded(8), 2);
});

test('challenge votes: majority decides, a tie goes to the doer', () => {
  const eligible = ['b', 'c', 'd']; // doer is a
  assert.equal(challengeResult({ b: 'redo' }, eligible), 'open');
  assert.equal(challengeResult({ b: 'redo', c: 'redo' }, eligible), 'redo');
  assert.equal(challengeResult({ b: 'redo', c: 'fair' }, eligible), 'open');
  assert.equal(challengeResult({ b: 'redo', c: 'fair', d: 'fair' }, eligible), 'fair');
  assert.equal(challengeResult({ b: 'redo', c: 'fair' }, ['b', 'c']), 'fair', 'tie goes to doer');
  assert.equal(challengeResult({ b: 'redo' }, ['b']), 'redo');
});
