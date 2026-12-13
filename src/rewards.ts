import { getPersistedValue, setPersistedValue } from './storage';
import {
  ApprenticeEvent,
  getActiveObstacleEvent,
  getCoinDropIntervalMs as getWobbleCoinDropIntervalMs,
  getHourlyCoins as getWobbleHourlyCoins,
  getNextCoinRemainingMs as getWobbleNextCoinRemainingMs,
  getObstacleSafeRemainingMinutes,
  getPendingCoins as getWobblePendingCoins,
  isApprenticeEventExpired,
  isObstacleSafe,
  isNegativeApprenticeEvent,
  resolveObstacleEvent,
} from './reward-events';
import { APP_STORAGE_PREFIX } from './app-identity';
import { getDailyCheckInRewardAmount, isDailyCheckInAvailable } from './check-in';
import { createId } from './id';

export type RewardReason =
  | 'claim'
  | 'masters_teaching'
  | 'golden_floor'
  | 'wobble_cleared'
  | 'friend_invite'
  | 'tower_exchanged'
  | 'tower_completed'
  | 'check_in'
  | 'promotion_point';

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
  lastCheckInDate: string | null;
  lastClaimedAt: string;
  steadyUntil: string | null;
  teachingBonus: number;
  apprenticeEvent: ApprenticeEvent | null;
  apprenticeEventStartedAt: string | null;
  openedGoldenFloorToday: boolean;
  invitedToday: boolean;
  completedTowers: number;
  towerExchangeCount: number;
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
  towerExchangeCount?: number;
  ledger?: RewardLedgerItem[];
};

const STORAGE_PREFIX = `${APP_STORAGE_PREFIX}:state:`;
const DEFAULT_TOWER_GOAL = 1000;
const TOWER_BREAK_EXCHANGE_COUNT = 5;
const STEADY_HOURS = 1;
const TEACHING_BONUS = 120;
const LEVELS: TowerLevel[] = [
  { name: '새 동전탑', minCoins: 0, nextCoins: 250 },
  { name: '작은 동전탑', minCoins: 250, nextCoins: 500 },
  { name: '든든한 동전탑', minCoins: 500, nextCoins: 800 },
  { name: '빛나는 동전탑', minCoins: 800, nextCoins: null },
];

export function createInitialState(userHash: string): RewardState {
  return {
    userHash,
    coins: 0,
    towerGoal: DEFAULT_TOWER_GOAL,
    streak: 1,
    lastVisitDate: getTodayKey(),
    lastCheckInDate: null,
    lastClaimedAt: new Date().toISOString(),
    steadyUntil: null,
    teachingBonus: 0,
    apprenticeEvent: null,
    apprenticeEventStartedAt: null,
    openedGoldenFloorToday: false,
    invitedToday: false,
    completedTowers: 0,
    towerExchangeCount: 0,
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
    towerGoal: DEFAULT_TOWER_GOAL,
    streak: getNextStreak(saved.lastVisitDate ?? null, saved.streak ?? 1),
    lastVisitDate: today,
    lastCheckInDate: saved.lastCheckInDate ?? null,
    lastClaimedAt: saved.lastClaimedAt ?? new Date().toISOString(),
    steadyUntil: saved.steadyUntil ?? saved.obstacleSafeUntil ?? saved.catSafeUntil ?? saved.boostUntil ?? null,
    teachingBonus: saved.teachingBonus ?? saved.superMouseBonus ?? 0,
    apprenticeEvent: hasApprenticeEventMarker ? (saved.apprenticeEvent ?? saved.wobbleEvent ?? saved.obstacleEvent ?? null) : null,
    apprenticeEventStartedAt: saved.apprenticeEventStartedAt ?? saved.wobbleEventStartedAt ?? saved.obstacleEventStartedAt ?? null,
    openedGoldenFloorToday: ledger.some((item) => item.rewardKey === `${today}:golden_floor`),
    invitedToday: ledger.some((item) => item.rewardKey === `${today}:friend_invite`),
    completedTowers: saved.completedTowers ?? saved.completedJars ?? 0,
    towerExchangeCount: saved.towerExchangeCount ?? 0,
    ledger,
  };
  const resolvedEvent = resolveObstacleEvent(next, !hasApprenticeEventMarker && saved.catEventActive === true);
  next.apprenticeEvent = resolvedEvent.apprenticeEvent;
  next.apprenticeEventStartedAt = resolvedEvent.apprenticeEventStartedAt;
  if (isApprenticeEventExpired(next) || (isObstacleSafe(next) && isNegativeApprenticeEvent(next.apprenticeEvent))) {
    next.apprenticeEvent = null;
    next.apprenticeEventStartedAt = null;
  }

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

  const availableCoins = Math.max(state.towerGoal - state.coins, 0);
  const appliedAmount = reward.amount > 0 ? Math.min(reward.amount, availableCoins) : reward.amount;
  if (reward.amount > 0 && appliedAmount <= 0) {
    return { state, granted: false };
  }

  const item: RewardLedgerItem = {
    ...reward,
    amount: appliedAmount,
    id: createId(),
    userHash: state.userHash,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: state.coins + appliedAmount,
    openedGoldenFloorToday: state.openedGoldenFloorToday || reward.reason === 'golden_floor',
    invitedToday: state.invitedToday || reward.reason === 'friend_invite',
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, granted: true };
}

/**
 * 오늘 출석 보상. 탑 목표를 넘겨도 출석 자체는 기록한다(보상은 남은 칸만큼만 쌓인다).
 */
export async function claimDailyCheckIn(state: RewardState, today = getTodayKey()) {
  if (!isDailyCheckInAvailable(state, today)) {
    return { state, claimed: 0, checkedIn: false };
  }

  const amount = Math.min(getDailyCheckInRewardAmount(state.streak), Math.max(state.towerGoal - state.coins, 0));
  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'check_in',
    rewardKey: `${today}:check_in`,
    amount,
    createdAt: new Date().toISOString(),
  };
  const next: RewardState = {
    ...state,
    coins: state.coins + amount,
    lastCheckInDate: today,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, claimed: amount, checkedIn: true };
}

/** 토스 포인트 지급이 끝난 기록. amount는 원 단위라 탑의 은동전에는 더하지 않는다. */
export async function recordPromotionPointReward(state: RewardState, amount: number, promotionKey: string) {
  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'promotion_point',
    rewardKey: `promotion_point:${promotionKey}`,
    amount,
    createdAt: new Date().toISOString(),
  };
  const next: RewardState = { ...state, ledger: [item, ...state.ledger].slice(0, 40) };

  await saveRewardState(next);
  return next;
}

export async function claimAccumulatedCoins(state: RewardState) {
  const now = Date.now();
  const pending = getPendingCoins(state, now);
  const bonus = state.teachingBonus;
  if (pending + bonus <= 0) {
    return { state, claimed: 0 };
  }

  const availableCoins = Math.max(state.towerGoal - state.coins, 0);
  const pendingAmount = Math.min(pending, availableCoins);
  const bonusAmount = Math.min(bonus, Math.max(availableCoins - pendingAmount, 0));
  const appliedAmount = pendingAmount + bonusAmount;
  if (appliedAmount <= 0) {
    return { state, claimed: 0 };
  }

  const createdAt = new Date(now).toISOString();
  const lastClaimedAt = pendingAmount > 0 ? getRemainderPreservingClaimedAt(state, now) : state.lastClaimedAt;
  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: bonusAmount > 0 ? 'masters_teaching' : 'claim',
    rewardKey: `${createdAt}:${bonusAmount > 0 ? 'masters_teaching' : 'claim'}`,
    amount: appliedAmount,
    createdAt,
  };

  const next: RewardState = {
    ...state,
    coins: state.coins + appliedAmount,
    lastClaimedAt,
    teachingBonus: bonus - bonusAmount,
    apprenticeEvent: null,
    apprenticeEventStartedAt: null,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, claimed: appliedAmount };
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
    id: createId(),
    userHash: state.userHash,
    reason: 'wobble_cleared',
    rewardKey: `${getTodayKey()}:wobble_cleared:${createId()}`,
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
  return exchangeTowerForReward(state);
}

export async function exchangeTowerForReward(state: RewardState) {
  if (state.coins < state.towerGoal) {
    return { state, exchanged: false, broke: false };
  }

  const nextExchangeCount = state.towerExchangeCount + 1;
  const broke = nextExchangeCount % TOWER_BREAK_EXCHANGE_COUNT === 0;

  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'tower_exchanged',
    rewardKey: `${getTodayKey()}:tower_exchanged:${createId()}`,
    amount: state.towerGoal,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: 0,
    completedTowers: state.completedTowers + 1,
    towerGoal: DEFAULT_TOWER_GOAL,
    towerExchangeCount: nextExchangeCount,
    apprenticeEvent: null,
    apprenticeEventStartedAt: null,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, exchanged: true, broke };
}

export function getPendingCoins(state: RewardState, now?: number) {
  return getWobblePendingCoins(state, now);
}

function getRemainderPreservingClaimedAt(state: RewardState, now: number) {
  const elapsedMs = now - new Date(state.lastClaimedAt).getTime();
  const intervalMs = getCoinDropIntervalMs(state);
  const remainderMs = elapsedMs % intervalMs;
  return new Date(now - remainderMs).toISOString();
}

export function getNextCoinRemainingMs(state: RewardState, now?: number) {
  return getWobbleNextCoinRemainingMs(state, now);
}

export function getCoinDropIntervalMs(state: RewardState, now?: number) {
  return getWobbleCoinDropIntervalMs(state, now);
}

export function getHourlyCoins(state: RewardState, now?: number) {
  return getWobbleHourlyCoins(state, now);
}

export function isTowerSteady(state: RewardState, now?: number) {
  return isObstacleSafe(state, now);
}

export function getTowerSteadyRemainingMinutes(state: RewardState, now?: number) {
  return getObstacleSafeRemainingMinutes(state, now);
}

export function getCurrentApprenticeEvent(state: RewardState, now?: number) {
  return getActiveObstacleEvent(state, now);
}

export function getTeachingBonus() {
  return TEACHING_BONUS;
}

export function getGoldenFloorCoins() {
  const rewards = [120, 160, 200, 240, 300, 500];
  return rewards[Math.floor(Math.random() * rewards.length)];
}

export function getTowerLevels() {
  return LEVELS;
}

export function getCurrentLevel(coins: number) {
  return [...LEVELS].reverse().find((level) => coins >= level.minCoins) ?? LEVELS[0];
}

export function getTowerProgress(state: RewardState) {
  return Math.min((state.coins / state.towerGoal) * 100, 100);
}

export function getTowerBreakRemainingCount(state: RewardState) {
  const remainder = state.towerExchangeCount % TOWER_BREAK_EXCHANGE_COUNT;
  return remainder === 0 ? TOWER_BREAK_EXCHANGE_COUNT : TOWER_BREAK_EXCHANGE_COUNT - remainder;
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
