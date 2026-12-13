import { createId } from './id';

type AnonymousKeyResult =
  | { type: 'HASH'; hash: string }
  | 'INVALID_CATEGORY'
  | 'ERROR'
  | undefined;

type FullScreenAdEvent =
  | { type: 'requested' }
  | { type: 'show' }
  | { type: 'impression' }
  | { type: 'clicked' }
  | { type: 'dismissed' }
  | { type: 'failedToShow' }
  | { type: 'loaded' }
  | { type: 'userEarnedReward'; data?: { unitType: string; unitAmount: number } };

type ContactsViralEvent = {
  type: 'sendViral';
  data: {
    rewardAmount: number;
    rewardUnit: string;
  };
};

type FriendInviteResult = {
  amount: number;
  unit: string;
  isMock: boolean;
  completed: boolean;
};

type BannerAdOptions = {
  variant: 'card' | 'expanded';
  onFallback?: () => void;
};

const DEV_USER_HASH_KEY = 'coin-tower:dev-user-hash';
const SDK_TIMEOUT_MS = 1200;
const REWARDED_AD_TIMEOUT_MS = 60 * 1000;
const isDev = import.meta.env.DEV;
let tossAdsInitializePromise: Promise<boolean> | null = null;

async function loadFramework(): Promise<Record<string, any> | null> {
  try {
    return await import('@apps-in-toss/web-framework');
  } catch {
    return null;
  }
}

function getOrCreateDevUserHash() {
  const saved = localStorage.getItem(DEV_USER_HASH_KEY);
  if (saved != null) {
    return saved;
  }

  const hash = `local-${createId()}`;
  localStorage.setItem(DEV_USER_HASH_KEY, hash);
  return hash;
}

export async function getUserHash() {
  const framework = await loadFramework();
  const getAnonymousKey = framework?.getAnonymousKey;

  if (typeof getAnonymousKey !== 'function') {
    return getOrCreateDevUserHash();
  }

  const result = (await withTimeout(getAnonymousKey(), SDK_TIMEOUT_MS).catch(
    () => undefined,
  )) as AnonymousKeyResult;
  if (result && result !== 'INVALID_CATEGORY' && result !== 'ERROR') {
    return result.hash;
  }

  return getOrCreateDevUserHash();
}

export async function showRewardedAd(adGroupId: string) {
  const framework = await loadFramework();
  const loadFullScreenAd = framework?.loadFullScreenAd;
  const showFullScreenAd = framework?.showFullScreenAd;

  if (
    typeof loadFullScreenAd !== 'function' ||
    typeof showFullScreenAd !== 'function' ||
    loadFullScreenAd.isSupported?.() === false ||
    showFullScreenAd.isSupported?.() === false
  ) {
    if (isDev) {
      await wait(700);
      return { earned: true, isMock: true };
    }

    return { earned: false, isMock: false };
  }

  const loaded = await withTimeout(new Promise<void>((resolve, reject) => {
    const unregister = loadFullScreenAd({
      options: { adGroupId },
      onEvent: (event: FullScreenAdEvent) => {
        if (event.type === 'loaded') {
          unregister();
          resolve();
        }
      },
      onError: reject,
    });
  }), SDK_TIMEOUT_MS).then(
    () => true,
    () => false,
  );

  if (!loaded) {
    if (isDev) {
      return { earned: true, isMock: true };
    }

    return { earned: false, isMock: false };
  }

  return withTimeout(new Promise<{ earned: boolean; isMock: boolean }>((resolve, reject) => {
    let settled = false;
    let unregister = () => undefined;
    const settle = (result: { earned: boolean; isMock: boolean }) => {
      if (settled) {
        return;
      }

      settled = true;
      unregister();
      resolve(result);
    };

    unregister = showFullScreenAd({
      options: { adGroupId },
      onEvent: (event: FullScreenAdEvent) => {
        if (event.type === 'userEarnedReward') {
          settle({ earned: true, isMock: false });
        }

        if (event.type === 'dismissed' || event.type === 'failedToShow') {
          settle({ earned: false, isMock: false });
        }
      },
      onError: (error: unknown) => {
        if (!settled) {
          unregister();
        }
        reject(error);
      },
    });
  }), REWARDED_AD_TIMEOUT_MS).catch(() => (isDev ? { earned: true, isMock: true } : { earned: false, isMock: false }));
}

export async function startFriendInvite(moduleId: string) {
  const framework = await loadFramework();
  const contactsViral = framework?.contactsViral;

  if (typeof contactsViral !== 'function') {
    return getMockFriendInviteResult();
  }

  return withTimeout(new Promise<FriendInviteResult>((resolve, reject) => {
    const unregister = contactsViral({
      options: { moduleId },
      onEvent: (event: ContactsViralEvent) => {
        if (event.type === 'sendViral') {
          unregister?.();
          resolve({
            amount: event.data.rewardAmount,
            unit: event.data.rewardUnit,
            isMock: false,
            completed: true,
          });
        }
      },
      onError: (error: unknown) => {
        unregister?.();
        reject(error);
      },
    });
  }), SDK_TIMEOUT_MS).catch(getMockFriendInviteResult);
}

export async function attachBannerAd(adGroupId: string, element: HTMLElement, options: BannerAdOptions) {
  const framework = await loadFramework();
  const TossAds = framework?.TossAds;

  if (
    adGroupId.trim().length === 0 ||
    TossAds == null ||
    typeof TossAds.initialize !== 'function' ||
    typeof TossAds.attachBanner !== 'function' ||
    TossAds.initialize.isSupported?.() === false ||
    TossAds.attachBanner.isSupported?.() === false
  ) {
    options.onFallback?.();
    return null;
  }

  const initialized = await initializeTossAds(TossAds);
  if (!initialized) {
    options.onFallback?.();
    return null;
  }

  const attached = TossAds.attachBanner(adGroupId, element, {
    theme: 'auto',
    tone: 'blackAndWhite',
    variant: options.variant,
    callbacks: {
      onNoFill: options.onFallback,
      onAdFailedToRender: options.onFallback,
    },
  });

  return attached as { destroy: () => void };
}

function initializeTossAds(TossAds: any) {
  if (tossAdsInitializePromise != null) {
    return tossAdsInitializePromise;
  }

  tossAdsInitializePromise = new Promise<boolean>((resolve) => {
    TossAds.initialize({
      callbacks: {
        onInitialized: () => resolve(true),
        onInitializationFailed: () => resolve(false),
      },
    });
  });

  return tossAdsInitializePromise;
}

function getMockFriendInviteResult(): Promise<FriendInviteResult> | FriendInviteResult {
  if (isDev) {
    return wait(500).then(() => ({ amount: 300, unit: 'silver_coin', isMock: true, completed: true }));
  }

  return { amount: 0, unit: 'silver_coin', isMock: false, completed: false };
}

function wait(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('SDK_TIMEOUT')), ms);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}
