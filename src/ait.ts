import { APP_STORAGE_PREFIX } from './app-identity';
import {
  createConversionEventLogParams,
  type ConversionEventName,
  type ConversionEventPayload,
} from './conversion-events';
import { createId } from './id';
import { isTestPromotionCode } from './promotion';
import { isBannerRestricted, isAdRestrictionActive } from './ad-errors';
import { RewardedAdController, type RewardedAdOutcome } from './rewarded-ad';
import { isSdkFunctionSupported } from './sdk-support';

type AnonymousKeyResult =
  | { type: 'HASH'; hash: string }
  | 'INVALID_CATEGORY'
  | 'ERROR'
  | undefined;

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

type PromotionRewardResult =
  | { key: string }
  | { errorCode: string; message: string }
  | 'ERROR'
  | undefined;

export type PromotionRewardStatus =
  | { granted: true; key: string; isMock: boolean; isTest: boolean }
  | { granted: false; errorCode?: string; message: string; isMock: boolean; isTest: boolean };

type BannerAdOptions = {
  variant: 'card' | 'expanded';
  onRendered?: () => void;
  onFallback?: () => void;
};

const DEV_USER_HASH_KEY = `${APP_STORAGE_PREFIX}:dev-user-hash`;
// 1.2초는 느린 기기에서 getAnonymousKey가 넘겨 dev 해시로 빠지며 사용자 상태가 갈라졌다. 돈 항아리와 같게 맞춘다.
const SDK_TIMEOUT_MS = 15_000;
// 공유 화면에서 친구를 고르는 동안 기다린다.
const CONTACTS_VIRAL_TIMEOUT_MS = 3 * 60_000;
const PROMOTION_TIMEOUT_MS = 15_000;
const REWARDED_AD_TIMEOUT_MS = 90 * 1000;
const isDev = import.meta.env.DEV;
let tossAdsInitializePromise: Promise<boolean> | null = null;
let frameworkPromise: Promise<Record<string, any> | null> | null = null;

function loadFramework(): Promise<Record<string, any> | null> {
  if (frameworkPromise == null) {
    frameworkPromise = import('@apps-in-toss/web-framework').catch(() => null);
  }

  return frameworkPromise;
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

const rewardedAdControllers = new Map<string, Promise<RewardedAdController | null>>();

function getAdRestrictionStorageKey(adGroupId: string) {
  return `${APP_STORAGE_PREFIX}:ad-restricted:${adGroupId}`;
}

function readAdRestrictedAt(adGroupId: string) {
  try {
    return localStorage.getItem(getAdRestrictionStorageKey(adGroupId));
  } catch {
    return null;
  }
}

function writeAdRestrictedAt(adGroupId: string, value: string | null) {
  try {
    if (value == null) {
      localStorage.removeItem(getAdRestrictionStorageKey(adGroupId));
    } else {
      localStorage.setItem(getAdRestrictionStorageKey(adGroupId), value);
    }
  } catch {
    // 저장하지 못해도 이번 실행 안에서는 controller가 상태를 들고 있다.
  }
}

/**
 * 보상형 광고 controller. SDK가 광고를 지원하지 않는 환경(일반 브라우저, 오래된 토스앱)이면 null.
 * 앱을 열 때 preload()를 불러 두면 12/26 이후 1005(제한된 지면)를 버튼을 누르기 전에 알 수 있다.
 */
export function getRewardedAdController(adGroupId: string) {
  const cached = rewardedAdControllers.get(adGroupId);

  if (cached != null) {
    return cached;
  }

  const created = loadFramework().then((framework) => {
    const loadFullScreenAd = framework?.loadFullScreenAd;
    const showFullScreenAd = framework?.showFullScreenAd;

    // 브릿지가 없으면 isSupported()가 false 대신 예외를 던지므로 isSdkFunctionSupported로 감싼다.
    if (
      adGroupId.trim().length === 0 ||
      !isSdkFunctionSupported(loadFullScreenAd) ||
      !isSdkFunctionSupported(showFullScreenAd)
    ) {
      return null;
    }

    return new RewardedAdController({
      adGroupId,
      load: (params) => loadFullScreenAd(params),
      show: (params) => showFullScreenAd(params),
      now: () => Date.now(),
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (id) => window.clearTimeout(id as number),
      readRestrictedAt: () => readAdRestrictedAt(adGroupId),
      writeRestrictedAt: (value) => writeAdRestrictedAt(adGroupId, value),
      showTimeoutMs: REWARDED_AD_TIMEOUT_MS,
    });
  });

  rewardedAdControllers.set(adGroupId, created);
  return created;
}

export async function showRewardedAd(adGroupId: string): Promise<{ outcome: RewardedAdOutcome; isMock: boolean }> {
  const controller = await getRewardedAdController(adGroupId);

  if (controller == null) {
    if (isDev) {
      await wait(700);
      return { outcome: 'earned', isMock: true };
    }

    return { outcome: 'unavailable', isMock: false };
  }

  return { outcome: await controller.show(), isMock: false };
}

export async function trackConversionEvent(eventName: ConversionEventName, params: ConversionEventPayload = {}) {
  const framework = await loadFramework();
  const eventLog = framework?.eventLog;

  if (typeof eventLog !== 'function') {
    return;
  }

  await Promise.resolve()
    .then(() => eventLog(createConversionEventLogParams(eventName, params)))
    .catch(() => undefined);
}

/**
 * 토스 포인트 지급(프로모션). 실패 코드는 promotion.ts의 describePromotionFailure로 해석한다.
 * 개발 서버에서는 SDK가 없으면 mock 지급으로 통과시킨다.
 */
export async function grantPromotionPoint(promotionCode: string, amount: number): Promise<PromotionRewardStatus> {
  const framework = await loadFramework();
  const grantPromotionReward = framework?.grantPromotionReward;
  const isTest = isTestPromotionCode(promotionCode);

  if (promotionCode.trim().length === 0 || amount <= 0 || !isSdkFunctionSupported(grantPromotionReward)) {
    if (isDev) {
      await wait(400);
      return { granted: true, key: `local-promotion-${createId()}`, isMock: true, isTest };
    }

    return {
      granted: false,
      message:
        promotionCode.trim().length === 0
          ? '지금은 포인트를 받을 수 없어요.'
          : '현재 토스앱 버전에서는 포인트를 받을 수 없어요. 토스앱을 업데이트해 주세요.',
      isMock: false,
      isTest,
    };
  }

  const result = (await withTimeout(
    Promise.resolve().then(() => grantPromotionReward({ params: { promotionCode, amount } })),
    PROMOTION_TIMEOUT_MS,
  ).catch(() => 'ERROR')) as PromotionRewardResult;

  if (!result) {
    return {
      granted: false,
      message: '현재 토스앱 버전에서는 포인트를 받을 수 없어요. 토스앱을 업데이트해 주세요.',
      isMock: false,
      isTest,
    };
  }

  if (result === 'ERROR') {
    return { granted: false, message: '토스 포인트 지급 중 오류가 발생했어요.', isMock: false, isTest };
  }

  if ('key' in result) {
    return { granted: true, key: result.key, isMock: false, isTest };
  }

  return {
    granted: false,
    errorCode: result.errorCode,
    message: result.message || '토스 포인트 지급에 실패했어요.',
    isMock: false,
    isTest,
  };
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
  }), CONTACTS_VIRAL_TIMEOUT_MS).catch(getMockFriendInviteResult);
}

/**
 * 배너를 붙인다. 초기화 실패, 재고 없음, 렌더링 실패(1005 포함)면 onFallback으로 알리고
 * 호출하는 쪽은 광고 영역을 숨긴다. 1005는 기록해 두고 재확인 시간 전까지 다시 요청하지 않는다.
 */
export async function attachBannerAd(adGroupId: string, element: HTMLElement, options: BannerAdOptions) {
  if (adGroupId.trim().length === 0 || isAdRestrictionActive(readAdRestrictedAt(adGroupId), Date.now())) {
    options.onFallback?.();
    return null;
  }

  const framework = await loadFramework();
  const TossAds = framework?.TossAds;

  if (TossAds == null || !isSdkFunctionSupported(TossAds.initialize) || !isSdkFunctionSupported(TossAds.attachBanner)) {
    options.onFallback?.();
    return null;
  }

  const initialized = await initializeTossAds(TossAds);
  if (!initialized) {
    options.onFallback?.();
    return null;
  }

  try {
    const attached = TossAds.attachBanner(adGroupId, element, {
      theme: 'auto',
      tone: 'blackAndWhite',
      variant: options.variant,
      callbacks: {
        onAdRendered: options.onRendered,
        onNoFill: options.onFallback,
        onAdFailedToRender: (payload: unknown) => {
          if (isBannerRestricted(payload)) {
            writeAdRestrictedAt(adGroupId, new Date().toISOString());
          }

          options.onFallback?.();
        },
      },
    });

    return attached as { destroy: () => void };
  } catch {
    options.onFallback?.();
    return null;
  }
}

function initializeTossAds(TossAds: any) {
  if (tossAdsInitializePromise != null) {
    return tossAdsInitializePromise;
  }

  // 초기화 결과는 한 번만 받는다. 실패해도 이번 실행 동안 다시 초기화하지 않는다.
  tossAdsInitializePromise = new Promise<boolean>((resolve) => {
    try {
      TossAds.initialize({
        callbacks: {
          onInitialized: () => resolve(true),
          onInitializationFailed: () => resolve(false),
        },
      });
    } catch {
      resolve(false);
    }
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

export type ShareLinkResult = { shared: boolean; isMock: boolean };

/**
 * 공식 미니앱 공유 링크(Share.createLink)를 만들고 공유 시트(Share.sendMessage)로 보낸다.
 * 링크를 받은 사람은 intoss://money-top?from=share 로 바로 메인 화면에 들어온다.
 * 오래된 토스앱이면 함수형 API(getTossShareLink, share)로 내려간다.
 */
export async function shareAppLink(options: { path: string; ogImageUrl?: string; buildMessage: (link: string) => string }) {
  const framework = await loadFramework();
  const Share = framework?.Share;
  const createLink: ((path: string, ogImageUrl?: string) => Promise<string>) | null =
    typeof Share?.createLink === 'function'
      ? (path, ogImageUrl) => Share.createLink(ogImageUrl != null ? { path, ogImageUrl } : { path })
      : typeof framework?.getTossShareLink === 'function'
        ? (path, ogImageUrl) => framework.getTossShareLink(path, ogImageUrl)
        : null;
  const sendMessage: ((message: string) => Promise<void>) | null =
    typeof Share?.sendMessage === 'function'
      ? (message) => Share.sendMessage({ message })
      : typeof framework?.share === 'function'
        ? (message) => framework.share({ message })
        : null;

  if (createLink == null || sendMessage == null) {
    if (isDev) {
      await wait(300);
      return { shared: true, isMock: true } satisfies ShareLinkResult;
    }

    return { shared: false, isMock: false } satisfies ShareLinkResult;
  }

  try {
    const link = await withTimeout(Promise.resolve().then(() => createLink(options.path, options.ogImageUrl)), SDK_TIMEOUT_MS);
    await sendMessage(options.buildMessage(link));
    return { shared: true, isMock: false } satisfies ShareLinkResult;
  } catch {
    if (isDev) {
      return { shared: true, isMock: true } satisfies ShareLinkResult;
    }

    return { shared: false, isMock: false } satisfies ShareLinkResult;
  }
}

export type NotificationAgreementOutcome = 'agreed' | 'rejected' | 'unavailable';

async function getNotificationRequestAgreement() {
  const framework = await loadFramework();
  const requestAgreement = framework?.Notification?.requestAgreement ?? framework?.requestNotificationAgreement;
  return isSdkFunctionSupported(requestAgreement) ? requestAgreement : null;
}

/** 이 토스앱에서 알림 동의 화면을 띄울 수 있는지(5.255.0 이상). 개발 서버는 mock으로 true. */
export async function isNotificationAgreementAvailable() {
  return (await getNotificationRequestAgreement()) != null || isDev;
}

/** 기능성 알림 동의 화면을 띄운다. templateCode는 콘솔 스마트 발송 템플릿 코드. */
export async function requestNotificationAgreement(templateCode: string): Promise<NotificationAgreementOutcome> {
  const requestAgreement = await getNotificationRequestAgreement();

  if (requestAgreement == null) {
    if (isDev) {
      await wait(300);
      return 'agreed';
    }

    return 'unavailable';
  }

  return withTimeout(
    new Promise<NotificationAgreementOutcome>((resolve) => {
      let cleanup: (() => void) | undefined;
      const finish = (outcome: NotificationAgreementOutcome) => {
        cleanup?.();
        resolve(outcome);
      };

      try {
        cleanup = requestAgreement({
          options: { templateCode },
          onEvent: (result: { type: string }) => {
            finish(result.type === 'agreementRejected' ? 'rejected' : 'agreed');
          },
          onError: () => finish('unavailable'),
        });
      } catch {
        finish('unavailable');
      }
    }),
    CONTACTS_VIRAL_TIMEOUT_MS,
  ).catch(() => 'unavailable' as const);
}

/** 성장 장치 이벤트(공유·바로가기·알림). 전환 이벤트와 같은 eventLog로 남긴다. */
export async function trackGrowthEvent(eventName: string, params: Record<string, string | number | boolean | null> = {}) {
  const framework = await loadFramework();
  const eventLog = framework?.eventLog;

  if (typeof eventLog !== 'function') {
    return;
  }

  await Promise.resolve()
    .then(() => eventLog({ log_name: eventName, log_type: 'event', params: { event_name: eventName, ...params } }))
    .catch(() => undefined);
}
