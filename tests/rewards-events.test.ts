import assert from 'node:assert/strict';
import {
  getActiveObstacleEvent,
  getPendingCoins,
  isNegativeApprenticeEvent,
  resolveObstacleEventForTest,
  type RewardState,
} from '../src/reward-events.ts';

const now = new Date('2026-05-14T00:10:00.000Z').getTime();
const baseState: RewardState = {
  apprenticeEvent: null,
  steadyUntil: null,
  lastClaimedAt: new Date(now - 10 * 60 * 1000).toISOString(),
};

const focusedState = resolveObstacleEventForTest(baseState, 'focused', now);
const praiseState = resolveObstacleEventForTest(baseState, 'masters_praise', now);
const nervousState = resolveObstacleEventForTest(baseState, 'nervous', now);
const wobbleState = resolveObstacleEventForTest(baseState, 'wobble', now);

assert.equal(getActiveObstacleEvent(focusedState, now), 'focused');
assert.equal(getActiveObstacleEvent(praiseState, now), 'masters_praise');
assert.equal(getActiveObstacleEvent(nervousState, now), 'nervous');
assert.equal(getActiveObstacleEvent(wobbleState, now), 'wobble');

assert.equal(isNegativeApprenticeEvent('focused'), false);
assert.equal(isNegativeApprenticeEvent('masters_praise'), false);
assert.equal(isNegativeApprenticeEvent('nervous'), true);
assert.equal(isNegativeApprenticeEvent('wobble'), true);

assert.equal(getPendingCoins(baseState, now), 6);
assert.equal(getPendingCoins(focusedState, now), 8);
assert.equal(getPendingCoins(praiseState, now), 36);
assert.equal(getPendingCoins(nervousState, now), 3);
assert.equal(getPendingCoins(wobbleState, now), 4);

console.log('reward event tests passed');
