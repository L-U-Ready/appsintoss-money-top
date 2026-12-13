import assert from 'node:assert/strict';
import {
  formatWaitLabel,
  getBuddyMood,
  getHomeAction,
  getHomeHeadline,
  getTowerLayerCount,
} from '../src/home-screen.ts';

const base = { coins: 100, goal: 1000, canSell: true, pendingCoins: 0, checkInAvailable: false };

// 지금 할 일 우선순위: 팔기 → 받기 → 출석 → 기다리기
assert.equal(getHomeAction({ ...base, coins: 1000, pendingCoins: 3, checkInAvailable: true }), 'sell');
assert.equal(getHomeAction({ ...base, coins: 1000, canSell: false }), 'sell_paused');
assert.equal(getHomeAction({ ...base, pendingCoins: 3, checkInAvailable: true }), 'claim');
assert.equal(getHomeAction({ ...base, checkInAvailable: true }), 'check_in');
assert.equal(getHomeAction(base), 'wait');

// 표정
assert.equal(getBuddyMood({ action: 'wait', celebrating: true, troubled: true }), 'joy');
assert.equal(getBuddyMood({ action: 'sell', celebrating: false, troubled: true }), 'joy');
assert.equal(getBuddyMood({ action: 'claim', celebrating: false, troubled: true }), 'wobble');
assert.equal(getBuddyMood({ action: 'claim', celebrating: false, troubled: false }), 'ready');
assert.equal(getBuddyMood({ action: 'wait', celebrating: false, troubled: false }), 'idle');

// 제목·버튼 문구
const labels = {
  pendingLabel: '3닢',
  checkInLabel: '30닢',
  waitLabel: '4분 59초',
  saleTitle: '동전탑 팔기',
  saleDescription: '설명',
  saleButtonLabel: '광고 보고 팔기',
};
assert.equal(getHomeHeadline({ ...labels, action: 'claim' }).cta, '은동전 3닢 받기');
assert.equal(getHomeHeadline({ ...labels, action: 'sell' }).cta, '광고 보고 탑 팔기');
assert.equal(getHomeHeadline({ ...labels, action: 'sell', saleButtonLabel: '팔기' }).cta, '탑 팔기');
assert.equal(getHomeHeadline({ ...labels, action: 'sell_paused' }).ctaDisabled, true);
assert.equal(getHomeHeadline({ ...labels, action: 'wait' }).ctaDisabled, true);
assert.equal(getHomeHeadline({ ...labels, action: 'check_in' }).cta, '출석하고 30닢 받기');
for (const action of ['sell', 'sell_paused', 'claim', 'check_in', 'wait'] as const) {
  const headline = getHomeHeadline({ ...labels, action });
  // 어려운 말(장인, 제자, 수련)은 제목·버튼에 쓰지 않는다.
  assert.doesNotMatch(`${headline.before}${headline.strong}${headline.after}${headline.cta}`, /장인|제자|수련/);
}

// 탑 층 수: 모은 만큼만 올라간다.
assert.equal(getTowerLayerCount(0, 1000, 12), 0);
assert.equal(getTowerLayerCount(1, 1000, 12), 1);
assert.equal(getTowerLayerCount(500, 1000, 12), 6);
assert.equal(getTowerLayerCount(1000, 1000, 12), 12);
assert.equal(getTowerLayerCount(5000, 1000, 12), 12);

// 남은 시간
assert.equal(formatWaitLabel(299_000), '4분 59초');
assert.equal(formatWaitLabel(40_000), '40초');
assert.equal(formatWaitLabel(120_000), '2분');
assert.equal(formatWaitLabel(-5), '0초');

console.log('home screen tests passed');
