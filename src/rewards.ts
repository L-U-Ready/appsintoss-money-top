import { getPersistedValue, setPersistedValue } from './storage';
import {
  ApprenticeEvent,
  getActiveObstacleEvent,
  getCoinDropIntervalMs as getWobbleCoinDropIntervalMs,
  getHourlyCoins as getWobbleHourlyCoins,
  getNextCoinRemainingMs as getWobbleNextCoinRemainingMs,
  getObstacleSafeRemainingMinutes,
  getPendingCoins as getWobblePendingCoins,
  isObstacleSafe,
  resolveObstacleEvent,
} from './reward-events';

export type RewardReason =
  | 'claim'
  | 'masters_teaching'
  | 'golden_floor'
  | 'wobble_cleared'
  | 'friend_invite'
  | 'tower_completed';

export type RewardLedgerItem = {
  id: string;
  userHash: string;
  reason: RewardReason;
  rewardKey: string;
  amount: number;
  createdAt: string;
};

export type TowerLevel = {
  name: string;
  minCoins: number;
  nextCoins: number | null;
};

export type RewardState = {
  userHash: string;
  coins: number;
  towerGoal: number;
  streak: number;
  lastVisitDate: string | null;
  lastClaimedAt: string;
  steadyUntil: string | null;
  teachingBonus: number;
  apprenticeEvent: ApprenticeEvent | null;
  apprenticeEventStartedAt: string | null;
  openedGoldenFloorToday: boolean;
  invitedToday: boolean;
  completedTowers: number;
  ledger: RewardLedgerItem[];
};

type LegacyRewardState = Partial<RewardState> & {
  jarGoal?: number;
  completedJars?: number;
  superMouseBonus?: number;
  obstacleSafeUntil?: string | null;
  obstacleEvent?: ApprenticeEvent | null;
  obstacleEventStartedAt?: string | null;
  wobbleEvent?: ApprenticeEvent | null;
  wobbleEventStartedAt?: string | null;
  boostUntil?: string | null;
  catSafeUntil?: string | null;
  catEventActive?: boolean;
  ledger?: RewardLedgerItem[];
};

const STORAGE_PREFIX = 'coin-tower:state:';
const DEFAULT_TOWER_GOAL = 10000;
const STEADY_HOURS = 1;
const TEACHING_BONUS = 120;
const LEVELS: TowerLevel[] = [
  { name: '작은 동전탑', minCoins: 0, nextCoins: 2500 },
  { name: '든든한 동전탑', minCoins: 2500, nextCoins: 5000 },
  { name: '높아진 동전탑', minCoins: 5000, nextCoins: 8000 },
  { name: '빛나는 동전탑', minCoins: 8000, nextCoins: null },
];

export function createInitialState(userHash: string): RewardState {
  return {
    userHash,
    coins: 0,
    towerGoal: DEFAULT_TOWER_GOAL,
    streak: 1,
    lastVisitDate: getTodayKey(),
    lastClaimedAt: new Date().toISOString(),
    steadyUntil: null,
    teachingBonus: 0,
    apprenticeEvent: null,
    apprenticeEventStartedAt: null,
    openedGoldenFloorToday: false,
    invitedToday: false,
    completedTowers: 0,
    ledger: [],
  };
}

export async function loadRewardState(userHash: string): Promise<RewardState> {
  const raw = await getPersistedValue(`${STORAGE_PREFIX}${userHash}`);
  if (raw == null) {
    const initial = createInitialState(userHash);
    await saveRewardState(initial);
    return initial;
  }

  const saved = JSON.parse(raw) as LegacyRewardState;
  const today = getTodayKey();
  const ledger = saved.ledger ?? [];
  const hasApprenticeEventMarker =
    saved.apprenticeEventStartedAt != null || saved.wobbleEventStartedAt != null || saved.obstacleEventStartedAt != null;
  const next: RewardState = {
    userHash,
    coins: saved.coins ?? 0,
    towerGoal: saved.towerGoal ?? saved.jarGoal ?? DEFAULT_TOWER_GOAL,
    streak: getNextStreak(saved.lastVisitDate ?? null, saved.streak ?? 1),
    lastVisitDate: today,
    lastClaimedAt: saved.lastClaimedAt ?? new Date().toISOString(),
    steadyUntil: saved.steadyUntil ?? saved.obstacleSafeUntil ?? saved.catSafeUntil ?? saved.boostUntil ?? null,
    teachingBonus: saved.teachingBonus ?? saved.superMouseBonus ?? 0,
    apprenticeEvent: hasApprenticeEventMarker ? (saved.apprenticeEvent ?? saved.wobbleEvent ?? saved.obstacleEvent ?? null) : null,
    apprenticeEventStartedAt: saved.apprenticeEventStartedAt ?? saved.wobbleEventStartedAt ?? saved.obstacleEventStartedAt ?? null,
    openedGoldenFloorToday: ledger.some((item) => item.rewardKey === `${today}:golden_floor`),
    invitedToday: ledger.some((item) => item.rewardKey === `${today}:friend_invite`),
    completedTowers: saved.completedTowers ?? saved.completedJars ?? 0,
    ledger,
  };
  const resolvedEvent = resolveObstacleEvent(next, !hasApprenticeEventMarker && saved.catEventActive === true);
  next.apprenticeEvent = resolvedEvent.apprenticeEvent;
  next.apprenticeEventStartedAt = resolvedEvent.apprenticeEventStartedAt;

  if (
    next.lastVisitDate !== saved.lastVisitDate ||
    next.streak !== saved.streak ||
    next.apprenticeEvent !== saved.apprenticeEvent ||
    next.apprenticeEventStartedAt !== saved.apprenticeEventStartedAt ||
    next.steadyUntil !== saved.steadyUntil
  ) {
    await saveRewardState(next);
  }

  return next;
}

export async function saveRewardState(state: RewardState) {
  await setPersistedValue(`${STORAGE_PREFIX}${state.userHash}`, JSON.stringify(state));
}

export async function grantReward(
  state: RewardState,
  reward: Omit<RewardLedgerItem, 'id' | 'userHash' | 'createdAt'>,
) {
  if (state.ledger.some((item) => item.rewardKey === reward.rewardKey)) {
    return { state, granted: false };
  }

  const item: RewardLedgerItem = {
    ...reward,
    id: crypto.randomUUID(),
    userHash: state.userHash,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: Math.min(state.coins + reward.amount, state.towerGoal),
    openedGoldenFloorToday: state.openedGoldenFloorToday || reward.reason === 'golden_floor',
    invitedToday: state.invitedToday || reward.reason === 'friend_invite',
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, granted: true };
}

export async function claimAccumulatedCoins(state: RewardState) {
  const pending = getPendingCoins(state);
  const bonus = state.teachingBonus;
  if (pending + bonus <= 0) {
    return { state, claimed: 0 };
  }

  const amount = pending + bonus;
  const item: RewardLedgerItem = {
    id: crypto.randomUUID(),
    userHash: state.userHash,
    reason: bonus > 0 ? 'masters_teaching' : 'claim',
    rewardKey: `${new Date().toISOString()}:${bonus > 0 ? 'masters_teaching' : 'claim'}`,
    amount,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: Math.min(state.coins + amount, state.towerGoal),
    lastClaimedAt: new Date().toISOString(),
    teachingBonus: 0,
    apprenticeEvent: null,
    apprenticeEventStartedAt: null,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, claimed: amount };
}

export async function receiveMastersTeaching(state: RewardState) {
  const next: RewardState = {
    ...state,
    teachingBonus: Math.max(state.teachingBonus, TEACHING_BONUS),
  };

  await saveRewardState(next);
  return next;
}

export async function steadyTowerWithAd(state: RewardState) {
  const steadyUntil = new Date(Date.now() + STEADY_HOURS * 60 * 60 * 1000).toISOString();
  const item: RewardLedgerItem = {
    id: crypto.randomUUID(),
    userHash: state.userHash,
    reason: 'wobble_cleared',
    rewardKey: `${getTodayKey()}:wobble_cleared:${crypto.randomUUID()}`,
    amount: 0,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    steadyUntil,
    apprenticeEvent: null,
    apprenticeEventStartedAt: null,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return next;
}

export async function completeTower(state: RewardState) {
  if (state.coins < state.towerGoal) {
    return { state, completed: false };
  }

  const item: RewardLedgerItem = {
    id: crypto.randomUUID(),
    userHash: state.userHash,
    reason: 'tower_completed',
    rewardKey: `${getTodayKey()}:tower_completed:${crypto.randomUUID()}`,
    amount: state.towerGoal,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: 0,
    completedTowers: state.completedTowers + 1,
    towerGoal: Math.round(state.towerGoal * 1.15),
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, completed: true };
}

export function getPendingCoins(state: RewardState) {
  return getWobblePendingCoins(state);
}

export function getNextCoinRemainingMs(state: RewardState) {
  return getWobbleNextCoinRemainingMs(state);
}

export function getCoinDropIntervalMs(state: RewardState) {
  return getWobbleCoinDropIntervalMs(state);
}

export function getHourlyCoins(state: RewardState) {
  return getWobbleHourlyCoins(state);
}

export function isTowerSteady(state: RewardState) {
  return isObstacleSafe(state);
}

export function getTowerSteadyRemainingMinutes(state: RewardState) {
  return getObstacleSafeRemainingMinutes(state);
}

export function getCurrentApprenticeEvent(state: RewardState) {
  return getActiveObstacleEvent(state);
}

export function getTeachingBonus() {
  return TEACHING_BONUS;
}

export function getGoldenFloorCoins() {
  const rewards = [120, 160, 200, 240, 300, 500];
  return rewards[Math.floor(Math.random() * rewards.length)];
}

export function getCurrentLevel(coins: number) {
  return [...LEVELS].reverse().find((level) => coins >= level.minCoins) ?? LEVELS[0];
}

export function getTowerProgress(state: RewardState) {
  return Math.min((state.coins / state.towerGoal) * 100, 100);
}

export function getTodayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getNextStreak(lastVisitDate: string | null, currentStreak: number) {
  if (lastVisitDate == null) {
    return 1;
  }

  if (lastVisitDate === getTodayKey()) {
    return currentStreak;
  }

  if (lastVisitDate === getYesterdayKey()) {
    return currentStreak + 1;
  }

  return 1;
}

function getYesterdayKey() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(yesterday);
}
