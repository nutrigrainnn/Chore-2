import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missionPoints, missionsAway } from '../src/core/points.js';
import { CONFIG } from '../src/config.js';

test('points are effort × dread', () => {
  assert.equal(missionPoints('S', 1), 1);
  assert.equal(missionPoints('M', 2), 4);
  assert.equal(missionPoints('L', 3), 9);
});

test('dreaded chores are worth more', () => {
  assert.ok(missionPoints('S', 3) > missionPoints('S', 1));
});

test('points stay in single digits to low double digits', () => {
  for (const effort of Object.keys(CONFIG.points.effort)) {
    for (let d = CONFIG.points.dread.min; d <= CONFIG.points.dread.max; d++) {
      const p = missionPoints(effort, d);
      assert.ok(p >= 1 && p <= 20, `${effort}/${d} gave ${p}`);
    }
  }
});

test('bad input is rejected', () => {
  assert.throws(() => missionPoints('XL', 1));
  assert.throws(() => missionPoints('S', 0));
  assert.throws(() => missionPoints('S', 1.5));
});

test('missions away rounds up and never goes negative', () => {
  assert.equal(missionsAway(38, 50, 4), 3);
  assert.equal(missionsAway(50, 50, 4), 0);
  assert.equal(missionsAway(60, 50, 4), 0);
  assert.equal(missionsAway(0, 10, 0), 10);
});

test('pricing is NZD and the household cap is 8', () => {
  assert.equal(CONFIG.pricing.currency, 'NZD');
  assert.equal(CONFIG.household.maxPlayers, 8);
  assert.equal(CONFIG.household.freePlanMaxPlayers, 2);
});
