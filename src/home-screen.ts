/**
 * 메인 화면이 '지금 할 일' 하나를 고른다. 순수 함수라 SDK 없이 테스트한다.
 *
 * 우선순위: 탑이 다 찼으면 팔기 → 받을 은동전이 있으면 받기 → 출석 전이면 출석 → 기다리기.
 * 고른 일은 화면 맨 아래 고정 버튼 하나와 제목 한 줄로만 보여준다.
 */

export type HomeAction = 'sell' | 'sell_paused' | 'claim' | 'check_in' | 'wait';

export type BuddyMood = 'idle' | 'ready' | 'joy' | 'wobble';

export function getHomeAction(options: {
  coins: number;
  goal: number;
  canSell: boolean;
  pendingCoins: number;
  checkInAvailable: boolean;
}): HomeAction {
  if (options.coins >= options.goal) {
    return options.canSell ? 'sell' : 'sell_paused';
  }

  if (options.pendingCoins > 0) {
    return 'claim';
  }

  if (options.checkInAvailable) {
    return 'check_in';
  }

  return 'wait';
}

export function getBuddyMood(options: {
  action: HomeAction;
  celebrating: boolean;
  troubled: boolean;
}): BuddyMood {
  if (options.celebrating || options.action === 'sell') {
    return 'joy';
  }

  if (options.troubled) {
    return 'wobble';
  }

  if (options.action === 'claim' || options.action === 'check_in') {
    return 'ready';
  }

  return 'idle';
}

export type HomeHeadline = {
  /** 제목. strong 부분만 파란색으로 강조한다. */
  before: string;
  strong: string;
  after: string;
  description: string;
  cta: string;
  ctaDisabled: boolean;
};

export function getHomeHeadline(options: {
  action: HomeAction;
  pendingLabel: string;
  checkInLabel: string;
  waitLabel: string;
  saleTitle: string;
  saleDescription: string;
  saleButtonLabel: string;
}): HomeHeadline {
  switch (options.action) {
    case 'sell':
      return {
        before: '동전탑이 ',
        strong: '완성',
        after: '됐어요',
        description: options.saleDescription,
        cta: options.saleButtonLabel === '팔기' ? '탑 팔기' : options.saleButtonLabel.replace('팔기', '탑 팔기'),
        ctaDisabled: false,
      };
    case 'sell_paused':
      return {
        before: '동전탑이 ',
        strong: '완성',
        after: '됐어요',
        description: options.saleDescription,
        cta: '지금은 잠시 쉬어요',
        ctaDisabled: true,
      };
    case 'claim':
      return {
        before: '은동전 ',
        strong: options.pendingLabel,
        after: '이\n준비됐어요',
        description: '아래 버튼을 누르면 탑에 쌓여요.',
        cta: `은동전 ${options.pendingLabel} 받기`,
        ctaDisabled: false,
      };
    case 'check_in':
      return {
        before: '오늘 ',
        strong: '출석',
        after: '하고\n동전 받으세요',
        description: `오늘 출석하면 ${options.checkInLabel}을 받아요.`,
        cta: `출석하고 ${options.checkInLabel} 받기`,
        ctaDisabled: false,
      };
    case 'wait':
      return {
        before: '다음 은동전까지\n',
        strong: options.waitLabel,
        after: '',
        description: '그동안 아래 할 일을 해 보세요.',
        cta: `은동전 준비 중 · ${options.waitLabel}`,
        ctaDisabled: true,
      };
  }
}

/** 탑에 그릴 동전 층 수. 1닢이라도 있으면 한 층은 보인다. */
export function getTowerLayerCount(coins: number, goal: number, maxLayers: number) {
  if (coins <= 0 || goal <= 0) {
    return 0;
  }

  return Math.min(maxLayers, Math.max(1, Math.round((coins / goal) * maxLayers)));
}

/** 4:59 → '4분 59초', 0:40 → '40초' */
export function formatWaitLabel(ms: number) {
  const totalSeconds = Math.max(Math.ceil(ms / 1000), 0);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes === 0) {
    return `${seconds}초`;
  }

  return seconds === 0 ? `${minutes}분` : `${minutes}분 ${seconds}초`;
}
