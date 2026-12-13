import assert from 'node:assert/strict';
import {
  areAdFeaturesVisible,
  getRewardedAdMode,
  getTowerSaleCopy,
  getTowerSaleReward,
  getTowerSoldCopy,
  shouldProceedAfterAd,
  type RewardedAdMode,
  type TowerSaleReward,
} from '../src/reward-offer.ts';

// 광고 모드
assert.equal(getRewardedAdMode(true, false), 'live');
assert.equal(getRewardedAdMode(true, true), 'live');
assert.equal(getRewardedAdMode(false, true), 'dev-skip');
assert.equal(getRewardedAdMode(false, false), 'off');

// 프로모션이 없으면 앱 안 보상
const noPromotion = getTowerSaleReward({ promotionConfigured: false, promotionSuspended: false, promotionAmount: 5 });
assert.deepEqual(noPromotion, { kind: 'in_app' });
assert.deepEqual(getTowerSaleReward({ promotionConfigured: true, promotionSuspended: false, promotionAmount: 5 }), {
  kind: 'toss_point',
  amount: 5,
});
assert.deepEqual(getTowerSaleReward({ promotionConfigured: true, promotionSuspended: true, promotionAmount: 5 }), {
  kind: 'toss_point_paused',
});

const modes: RewardedAdMode[] = ['live', 'dev-skip', 'off'];
const rewards: TowerSaleReward[] = [{ kind: 'in_app' }, { kind: 'toss_point', amount: 5 }, { kind: 'toss_point_paused' }];

for (const adMode of modes) {
  for (const reward of rewards) {
    const copy = getTowerSaleCopy({ reward, adMode, goalLabel: '1,000닢', breakRemainingCount: 5 });
    const text = `${copy.title} ${copy.description} ${copy.buttonLabel}`;

    // 개발용 안내(.env, 광고 그룹 ID)는 판매 카드 문구에 절대 나오지 않는다.
    assert.doesNotMatch(text, /\.env|VITE_|광고 그룹|ID/, `${adMode}/${reward.kind}`);

    // 프로모션이 없으면 토스 포인트를 약속하지 않는다.
    if (reward.kind === 'in_app') {
      assert.doesNotMatch(text, /포인트/, `${adMode}/in_app`);
      assert.equal(copy.canSell, true);
    }

    // 광고를 띄울 수 없으면 광고를 요구하는 문구가 없다.
    if (adMode === 'off') {
      assert.doesNotMatch(text, /광고/, `off/${reward.kind}`);
    }
  }
}

const pointCopy = getTowerSaleCopy({ reward: { kind: 'toss_point', amount: 5 }, adMode: 'live', goalLabel: '1,000닢', breakRemainingCount: 2 });
assert.equal(pointCopy.title, '동전탑 팔고 토스 포인트 받기');
assert.match(pointCopy.description, /토스 포인트 5원/);
assert.equal(pointCopy.buttonLabel, '광고 보고 팔기');

const pausedCopy = getTowerSaleCopy({ reward: { kind: 'toss_point_paused' }, adMode: 'live', goalLabel: '1,000닢', breakRemainingCount: 2 });
assert.equal(pausedCopy.canSell, false);

assert.equal(getTowerSaleCopy({ reward: noPromotion, adMode: 'off', goalLabel: '1,000닢', breakRemainingCount: 5 }).buttonLabel, '팔기');

// 판매 완료 문구
assert.doesNotMatch(JSON.stringify(getTowerSoldCopy({ reward: noPromotion, broke: false, testPayout: false })), /포인트/);
assert.equal(getTowerSoldCopy({ reward: { kind: 'toss_point', amount: 5 }, broke: false, testPayout: true }).title, '테스트 지급 호출 완료');
assert.equal(getTowerSoldCopy({ reward: { kind: 'toss_point', amount: 5 }, broke: true, testPayout: false }).title, '토스 포인트 지급 요청 완료');

// 광고 기능 노출: ID 없음(출시), 1005, 미지원 토스앱이면 숨긴다.
assert.equal(areAdFeaturesVisible('off', null, false), false);
assert.equal(areAdFeaturesVisible('dev-skip', null, true), true);
assert.equal(areAdFeaturesVisible('live', null, false), true);
assert.equal(areAdFeaturesVisible('live', 'ready', false), true);
assert.equal(areAdFeaturesVisible('live', 'cooldown', false), true);
assert.equal(areAdFeaturesVisible('live', 'restricted', false), false);
assert.equal(areAdFeaturesVisible('live', 'restricted', true), false);
assert.equal(areAdFeaturesVisible('live', 'unsupported', false), false);
assert.equal(areAdFeaturesVisible('live', 'unsupported', true), true);

// 광고 결과 처리: 끝까지 본 경우만 보상, 광고를 못 띄우면 필수 기능은 광고 없이 진행.
assert.equal(shouldProceedAfterAd('earned', false), true);
assert.equal(shouldProceedAfterAd('not_earned', true), false);
assert.equal(shouldProceedAfterAd('restricted', true), true);
assert.equal(shouldProceedAfterAd('restricted', false), false);
assert.equal(shouldProceedAfterAd('unavailable', true), true);
assert.equal(shouldProceedAfterAd('unavailable', false), false);

console.log('reward offer tests passed');
