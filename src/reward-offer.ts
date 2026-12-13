/**
 * 광고·프로모션 설정에 따라 화면이 무엇을 약속할지 정한다.
 *
 * - 프로모션 코드가 없으면 '토스 포인트'를 약속하는 문구와 버튼을 보여주지 않는다.
 *   동전탑을 팔면 앱 안 보상(장인 훈장)만 받는다.
 * - 광고 그룹 ID가 없으면 출시 빌드에서는 광고가 필요한 기능을 숨기거나 광고 없이 열고,
 *   '.env에 넣으세요' 같은 개발용 안내는 개발 서버에서만 보인다.
 */

export type RewardedAdMode =
  /** 광고 그룹 ID가 있다. 실제 리워드 광고를 띄운다. */
  | 'live'
  /** 개발 서버인데 광고 그룹 ID가 없다. 광고 없이 통과시키고 개발용 안내를 띄운다. */
  | 'dev-skip'
  /** 출시 빌드인데 광고 그룹 ID가 없다. 광고가 필요한 기능은 숨기거나 광고 없이 연다. */
  | 'off';

export function getRewardedAdMode(hasAdGroupId: boolean, isDev: boolean): RewardedAdMode {
  if (hasAdGroupId) {
    return 'live';
  }

  return isDev ? 'dev-skip' : 'off';
}

export type TowerSaleReward =
  /** 프로모션이 설정돼 있고 멈추지 않았다. 팔면 토스 포인트 지급을 요청한다. */
  | { kind: 'toss_point'; amount: number }
  /** 프로모션은 설정돼 있지만 지급이 멈췄다. 포인트를 약속하지 않고 판매 버튼을 잠근다. */
  | { kind: 'toss_point_paused' }
  /** 프로모션이 없다. 팔면 앱 안 보상(장인 훈장)만 받는다. */
  | { kind: 'in_app' };

export function getTowerSaleReward(options: {
  promotionConfigured: boolean;
  promotionSuspended: boolean;
  promotionAmount: number;
}): TowerSaleReward {
  if (!options.promotionConfigured) {
    return { kind: 'in_app' };
  }

  if (options.promotionSuspended) {
    return { kind: 'toss_point_paused' };
  }

  return { kind: 'toss_point', amount: options.promotionAmount };
}

export type TowerSaleCopy = {
  title: string;
  description: string;
  buttonLabel: string;
  canSell: boolean;
};

export function getTowerSaleCopy(options: {
  reward: TowerSaleReward;
  adMode: RewardedAdMode;
  goalLabel: string;
  breakRemainingCount: number;
}): TowerSaleCopy {
  const needsAd = options.adMode !== 'off';
  const restart = `${options.breakRemainingCount}번 뒤 새 수련이 시작돼요.`;

  switch (options.reward.kind) {
    case 'toss_point':
      return {
        title: '동전탑 팔고 토스 포인트 받기',
        description: `${options.goalLabel}을 쌓고 ${needsAd ? '광고를 보면' : '팔면'} 토스 포인트 ${options.reward.amount}원을 받아요. ${restart}`,
        buttonLabel: needsAd ? '광고 보고 팔기' : '팔기',
        canSell: true,
      };
    case 'toss_point_paused':
      return {
        title: '동전탑 팔기',
        description: '지금은 포인트 받기를 쉬어요. 다시 열리면 모아둔 동전탑으로 바로 받을 수 있어요.',
        buttonLabel: '잠시 쉬어요',
        canSell: false,
      };
    case 'in_app':
      return {
        title: '동전탑 팔기',
        description: `${options.goalLabel}을 쌓고 ${needsAd ? '광고를 보면' : '팔면'} 장인 훈장을 받고 새 탑을 쌓아요. ${restart}`,
        buttonLabel: needsAd ? '광고 보고 팔기' : '팔기',
        canSell: true,
      };
  }
}

export function getTowerSoldCopy(options: { reward: TowerSaleReward; broke: boolean; testPayout: boolean }) {
  const next = options.broke ? '제자가 새 동전탑을 처음부터 다시 쌓아요.' : '새 동전탑이 준비됐어요.';

  if (options.reward.kind === 'toss_point') {
    return options.testPayout
      ? { title: '테스트 지급 호출 완료', description: `테스트 코드라 실제 포인트는 지급되지 않았어요. ${next}` }
      : { title: '토스 포인트 지급 요청 완료', description: `동전탑을 팔았어요. ${next}` };
  }

  return { title: '동전탑을 팔고 장인 훈장을 받았어요', description: next };
}

/**
 * 광고가 필요한 버튼(AD 배지, 장인의 가르침, 탑 흔들림 해결)을 보여줄지.
 * - 출시 빌드에서 광고 그룹 ID가 없으면 숨긴다.
 * - 1005(제한된 지면)를 받았으면 숨긴다.
 * - 토스앱이 광고를 지원하지 않으면 숨긴다(개발 서버는 mock 광고로 보여준다).
 */
export function areAdFeaturesVisible(
  adMode: RewardedAdMode,
  controllerStatus: string | null,
  isDev: boolean,
) {
  if (adMode === 'off') {
    return false;
  }

  if (adMode === 'dev-skip') {
    return true;
  }

  if (controllerStatus === 'restricted') {
    return false;
  }

  if (controllerStatus === 'unsupported') {
    return isDev;
  }

  return true;
}

/**
 * 광고 결과를 보고 다음 단계로 넘어갈지.
 * allowWithoutAd: 광고를 못 띄워도 진행해야 하는 기능(동전탑 팔기, 황금층). 공지대로
 * 1005·재고 부족·오류에서는 광고 없이 넘어간다. 사용자가 광고를 닫은 경우만 막는다.
 */
export function shouldProceedAfterAd(
  outcome: 'earned' | 'not_earned' | 'restricted' | 'unavailable',
  allowWithoutAd: boolean,
) {
  if (outcome === 'earned') {
    return true;
  }

  if (outcome === 'not_earned') {
    return false;
  }

  return allowWithoutAd;
}
