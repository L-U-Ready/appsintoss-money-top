import assert from 'node:assert/strict';
import {
  CONVERSION_EVENT_NAMES,
  createConversionEventLogParams,
  getProgressReachedEventKey,
  getProgressReachedStorageKey,
  PROGRESS_REACHED_EVENT,
} from '../src/conversion-events.ts';

assert.equal(PROGRESS_REACHED_EVENT, 'tower_progress_reached_goal');
assert.deepEqual([...CONVERSION_EVENT_NAMES], [
  'tower_progress_reached_goal',
  'reward_claim_started',
  'reward_claim_completed',
  'ad_watch_for_reward_started',
  'ad_watch_for_reward_completed',
  'reward_claim_blocked',
]);

assert.deepEqual(createConversionEventLogParams('reward_claim_started', { coins: 1000 }), {
  log_name: 'reward_claim_started',
  log_type: 'event',
  params: { event_name: 'reward_claim_started', coins: 1000 },
});

// 목표를 못 채웠으면 보내지 않는다. 채운 탑마다 키가 달라 한 번씩만 보낸다.
assert.equal(getProgressReachedEventKey({ coins: 999, goal: 1000, completedCount: 0 }), null);
assert.equal(getProgressReachedEventKey({ coins: 1000, goal: 1000, completedCount: 0 }), '0:1000');
assert.equal(getProgressReachedEventKey({ coins: 1000, goal: 1000, completedCount: 3 }), '3:1000');
assert.equal(getProgressReachedStorageKey('u1'), 'coin-tower:conversion:tower_progress_reached_goal:u1');

console.log('conversion event tests passed');
