export type ApprenticeEvent = 'focused' | 'masters_praise' | 'nervous' | 'wobble';

export type RewardState = {
  lastClaimedAt: string;
  apprenticeEvent: ApprenticeEvent | null;
  apprenticeEventStartedAt?: string | null;
  steadyUntil: string | null;
};

const BASE_COINS_PER_TRIP = 3;
const FOCUSED_COINS_PER_TRIP = 4;
const WOBBLE_COINS_PER_TRIP = 2;
const PRAISE_BONUS_COINS = 30;
const NORMAL_COIN_DROP_INTERVAL_MS = 5 * 60 * 1000;
const NERVOUS_COIN_DROP_INTERVAL_MS = 8 * 60 * 1000;
const MAX_ACCUMULATION_HOURS = 12;
const APPRENTICE_EVENT_DURATION_MS = 30 * 60 * 1000;
const APPRENTICE_EVENT_CHANCE = 0.25;
const EVENTS: ApprenticeEvent[] = ['focused', 'masters_praise', 'nervous', 'wobble'];
const STEADY_EVENTS: ApprenticeEvent[] = ['focused', 'masters_praise'];

export function getActiveObstacleEvent(state: RewardState, now = Date.now()) {
  if (state.apprenticeEvent == null) {
    return null;
  }

  if (isApprenticeEventExpired(state, now)) {
    return null;
  }

  if (isObstacleSafe(state, now) && isNegativeApprenticeEvent(state.apprenticeEvent)) {
    return null;
  }

  return state.apprenticeEvent;
}

export function isNegativeApprenticeEvent(event: ApprenticeEvent | null) {
  return event === 'nervous' || event === 'wobble';
}

export function isApprenticeEventExpired(state: RewardState, now = Date.now()) {
  if (state.apprenticeEvent == null || state.apprenticeEventStartedAt == null) {
    return false;
  }

  return now - new Date(state.apprenticeEventStartedAt).getTime() >= APPRENTICE_EVENT_DURATION_MS;
}

export function getPendingCoins(state: RewardState, now = Date.now()) {
  const elapsedMs = now - new Date(state.lastClaimedAt).getTime();
  const maxElapsedMs = MAX_ACCUMULATION_HOURS * 60 * 60 * 1000;
  const elapsedForRewardMs = Math.min(elapsedMs, maxElapsedMs);
  const trips = Math.floor(elapsedForRewardMs / getCoinDropIntervalMs(state, now));
  const activeEvent = getActiveObstacleEvent(state, now);
  const eventBonus = activeEvent === 'masters_praise' && trips > 0 ? PRAISE_BONUS_COINS : 0;
  return trips * getCoinsPerTrip(activeEvent) + eventBonus;
}

export function getNextCoinRemainingMs(state: RewardState, now = Date.now()) {
  const elapsedMs = now - new Date(state.lastClaimedAt).getTime();
  const intervalMs = getCoinDropIntervalMs(state, now);
  const remainder = elapsedMs % intervalMs;
  return remainder === 0 ? intervalMs : intervalMs - remainder;
}

export function getCoinDropIntervalMs(state: RewardState, now = Date.now()) {
  return getActiveObstacleEvent(state, now) === 'nervous' ? NERVOUS_COIN_DROP_INTERVAL_MS : NORMAL_COIN_DROP_INTERVAL_MS;
}

export function getHourlyCoins(state: RewardState, now = Date.now()) {
  return Math.floor((60 * 60 * 1000 * getCoinsPerTrip(getActiveObstacleEvent(state, now))) / getCoinDropIntervalMs(state, now));
}

export function getObstacleSafeRemainingMinutes(state: RewardState, now = Date.now()) {
  if (!isObstacleSafe(state, now) || state.steadyUntil == null) {
    return 0;
  }

  return Math.ceil((new Date(state.steadyUntil).getTime() - now) / 1000 / 60);
}

export function isObstacleSafe(state: RewardState, now = Date.now()) {
  return state.steadyUntil != null && new Date(state.steadyUntil).getTime() > now;
}

export function resolveObstacleEventForTest(state: RewardState, event: ApprenticeEvent | null, now = Date.now()) {
  if (event == null) {
    return { ...state, apprenticeEvent: null };
  }

  return {
    ...state,
    apprenticeEvent: event,
    apprenticeEventStartedAt: new Date(now).toISOString(),
  };
}

export function resolveObstacleEvent<T extends RewardState & { apprenticeEventStartedAt: string | null }>(
  state: T,
  skipRandomActivation: boolean,
): T {
  if (state.apprenticeEvent != null && state.apprenticeEventStartedAt != null && !isApprenticeEventExpired(state)) {
    return state;
  }

  if (skipRandomActivation || Math.random() >= APPRENTICE_EVENT_CHANCE) {
    return { ...state, apprenticeEvent: null, apprenticeEventStartedAt: null };
  }

  const eventPool = isObstacleSafe(state) ? STEADY_EVENTS : EVENTS;
  return {
    ...state,
    apprenticeEvent: eventPool[Math.floor(Math.random() * eventPool.length)],
    apprenticeEventStartedAt: new Date().toISOString(),
  };
}

function getCoinsPerTrip(event: ApprenticeEvent | null) {
  if (event === 'focused') {
    return FOCUSED_COINS_PER_TRIP;
  }

  if (event === 'wobble') {
    return WOBBLE_COINS_PER_TRIP;
  }

  return BASE_COINS_PER_TRIP;
}
