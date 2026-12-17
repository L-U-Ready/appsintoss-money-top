/**
 * 자연 유입을 늘리는 장치(공유 링크, 홈 화면 바로가기 안내, 기능성 알림 동의)의 규칙.
 * 순수 함수라 SDK 없이 테스트한다. SDK 호출은 ait.ts, 화면은 App.tsx에 있다.
 *
 * 앱인토스 인앱 광고 가이드 '자연 유입 방문자 늘리기' 기준:
 * - 토스 밖에서 공유 링크로 들어온 방문, 홈 화면 바로가기, 기능성 알림은 자연 유입에 포함된다.
 * - 알림 동의와 바로가기 안내는 앱을 써 보고 좋다고 느낀 뒤에 한다(열자마자 띄우지 않는다).
 */
import { APP_STORAGE_PREFIX } from './app-identity.ts';

/** 콘솔 slug. intoss://money-top 으로 열린다 (apps-in-toss.config.ts의 appName). */
export const APP_SCHEME_NAME = 'money-top';

/** 공유 링크로 들어온 방문을 알아보는 쿼리. intoss://money-top?from=share */
export const SHARE_ENTRY_QUERY_KEY = 'from';
export const SHARE_ENTRY_QUERY_VALUE = 'share';

/**
 * 공유 미리보기(OG) 이미지. 1200x600 PNG, 원본은 assets/og/money-top-og-1200x600.png.
 * 미니앱 번들 주소(money-top.apps.tossmini.com)는 토스앱 밖에서 열리지 않아(400) 크롤러가 못 읽는다.
 * 앱인토스는 OG 이미지를 콘솔에 등록하지 않고, 공개 https 주소를 ogImageUrl로 넘기라고 안내한다.
 * 이 레포는 공개 레포라 main에 올라간 원본을 raw 주소로 쓴다. 다른 곳에 올렸으면 .env로 바꾼다.
 */
export const DEFAULT_SHARE_OG_IMAGE_URL =
  'https://raw.githubusercontent.com/L-U-Ready/appsintoss-money-top/main/assets/og/money-top-og-1200x600.png';

export function getSharePath() {
  return `intoss://${APP_SCHEME_NAME}?${SHARE_ENTRY_QUERY_KEY}=${SHARE_ENTRY_QUERY_VALUE}`;
}

/** ogImageUrl은 https 절대 주소만 받는다. 아니면 넘기지 않는다(기본 미리보기). */
export function resolveOgImageUrl(configured: string | undefined) {
  const value = (configured ?? '').trim();
  const url = value.length > 0 ? value : DEFAULT_SHARE_OG_IMAGE_URL;
  return /^https:\/\/\S+$/.test(url) ? url : undefined;
}

export function isShareEntry(search: string) {
  try {
    return new URLSearchParams(search).get(SHARE_ENTRY_QUERY_KEY) === SHARE_ENTRY_QUERY_VALUE;
  } catch {
    return false;
  }
}

/** '내 탑 높이 보여주기' 메시지. 링크는 맨 끝에 붙인다. */
export function getShareMessage(options: { coins: number; completedTowers: number; link: string }) {
  const height =
    options.completedTowers > 0
      ? `동전탑을 ${options.completedTowers}개 완성하고, 지금 ${options.coins.toLocaleString()}닢째 쌓고 있어요.`
      : options.coins > 0
        ? `내 동전탑이 ${options.coins.toLocaleString()}닢까지 올라갔어요.`
        : '동전쌓기에서 은동전 탑을 쌓기 시작했어요.';

  return `${height}\n토스 동전쌓기에서 같이 쌓아요.\n${options.link}`;
}

// ---------------------------------------------------------------------------
// 홈 화면 바로가기 · 알림 동의 카드

export type GrowthPrompt = 'shortcut' | 'notification';

export type GrowthPromptState = {
  /** 닫았거나 끝낸 카드. 다시 띄우지 않는다. */
  done: GrowthPrompt[];
  /** 마지막으로 카드를 보여준 날(YYYY-MM-DD). 카드는 하루에 하나만. */
  lastShownDate: string | null;
};

export const GROWTH_PROMPT_STORAGE_KEY = `${APP_STORAGE_PREFIX}:growth-prompts`;

export function createGrowthPromptState(): GrowthPromptState {
  return { done: [], lastShownDate: null };
}

export function parseGrowthPromptState(raw: string | null | undefined): GrowthPromptState {
  if (raw == null || raw.trim().length === 0) {
    return createGrowthPromptState();
  }

  try {
    const parsed = JSON.parse(raw) as Partial<GrowthPromptState>;
    const done = Array.isArray(parsed.done)
      ? parsed.done.filter((item): item is GrowthPrompt => item === 'shortcut' || item === 'notification')
      : [];
    const lastShownDate = typeof parsed.lastShownDate === 'string' ? parsed.lastShownDate : null;
    return { done, lastShownDate };
  } catch {
    return createGrowthPromptState();
  }
}

/**
 * 지금 띄울 카드 하나를 고른다. 없으면 null.
 *
 * - 이번 실행에서 동전을 받는 등 결과를 한 번 본 뒤에만(열자마자 띄우지 않음)
 * - 하루에 카드 하나, 오늘 이미 보여줬으면 그 카드를 계속 보여 준다(같은 날 다른 카드는 안 띄움)
 * - 닫은 카드는 다시 안 띄움
 * - 바로가기 안내가 먼저, 다음 날 알림 동의(템플릿 코드와 SDK가 있을 때만)
 */
export function pickGrowthPrompt(options: {
  state: GrowthPromptState;
  today: string;
  sawResultThisSession: boolean;
  notificationAvailable: boolean;
  /** 오늘 이미 보여준 카드(이번 실행에서 띄운 것). 같은 날 다시 그려도 바뀌지 않게. */
  shownToday: GrowthPrompt | null;
}): GrowthPrompt | null {
  const { state, today } = options;

  if (options.shownToday != null) {
    return state.done.includes(options.shownToday) ? null : options.shownToday;
  }

  if (!options.sawResultThisSession || state.lastShownDate === today) {
    return null;
  }

  if (!state.done.includes('shortcut')) {
    return 'shortcut';
  }

  if (options.notificationAvailable && !state.done.includes('notification')) {
    return 'notification';
  }

  return null;
}

export function markGrowthPromptShown(state: GrowthPromptState, today: string): GrowthPromptState {
  return { ...state, lastShownDate: today };
}

export function markGrowthPromptDone(state: GrowthPromptState, prompt: GrowthPrompt): GrowthPromptState {
  return state.done.includes(prompt) ? state : { ...state, done: [...state.done, prompt] };
}

export function isNotificationTemplateConfigured(templateCode: string | undefined) {
  return (templateCode ?? '').trim().length > 0;
}
