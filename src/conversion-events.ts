import { APP_STORAGE_PREFIX, CONTAINER_EVENT_KEY } from './app-identity.ts';

export const CONVERSION_EVENT_NAMES = [
  `${CONTAINER_EVENT_KEY}_progress_reached_goal`,
  'reward_claim_started',
  'reward_claim_completed',
  'ad_watch_for_reward_started',
  'ad_watch_for_reward_completed',
  'reward_claim_blocked',
] as const;

export type ConversionEventName = (typeof CONVERSION_EVENT_NAMES)[number];

export type ConversionEventPayload = Record<string, string | number | boolean | null | undefined>;

export const PROGRESS_REACHED_EVENT: ConversionEventName = CONVERSION_EVENT_NAMES[0];

export function createConversionEventLogParams(
  eventName: ConversionEventName,
  params: ConversionEventPayload = {},
) {
  return {
    log_name: eventName,
    log_type: 'event',
    params: {
      event_name: eventName,
      ...params,
    },
  } as const;
}

/** 목표를 채운 그릇마다 한 번만 이벤트를 보내도록 키를 만든다. 아직 못 채웠으면 null. */
export function getProgressReachedEventKey(progress: { coins: number; goal: number; completedCount: number }) {
  if (progress.coins < progress.goal) {
    return null;
  }

  return `${progress.completedCount}:${progress.goal}`;
}

export function getProgressReachedStorageKey(userHash: string) {
  return `${APP_STORAGE_PREFIX}:conversion:${PROGRESS_REACHED_EVENT}:${userHash}`;
}
