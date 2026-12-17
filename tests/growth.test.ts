import assert from 'node:assert/strict';
import {
  createGrowthPromptState,
  DEFAULT_SHARE_OG_IMAGE_URL,
  getShareMessage,
  getSharePath,
  isNotificationTemplateConfigured,
  isShareEntry,
  markGrowthPromptDone,
  markGrowthPromptShown,
  parseGrowthPromptState,
  pickGrowthPrompt,
  resolveOgImageUrl,
} from '../src/growth.ts';

// 공유 링크 경로와 진입 판별
assert.equal(getSharePath(), 'intoss://money-top?from=share');
assert.equal(isShareEntry('?from=share'), true);
assert.equal(isShareEntry('?from=share&x=1'), true);
assert.equal(isShareEntry(''), false);
assert.equal(isShareEntry('?from=push'), false);

// OG 이미지: https 절대 주소만, 비면 레포 원본
assert.equal(resolveOgImageUrl(undefined), DEFAULT_SHARE_OG_IMAGE_URL);
assert.equal(resolveOgImageUrl('  '), DEFAULT_SHARE_OG_IMAGE_URL);
assert.equal(resolveOgImageUrl('https://cdn.example.com/og.png'), 'https://cdn.example.com/og.png');
assert.equal(resolveOgImageUrl('http://cdn.example.com/og.png'), undefined);
assert.equal(resolveOgImageUrl('/og.png'), undefined);
assert.match(DEFAULT_SHARE_OG_IMAGE_URL, /^https:\/\/.+\.png$/);

// 공유 문구: 탑 높이 + 링크를 맨 끝에
const link = 'https://toss.im/_m/abc';
assert.match(getShareMessage({ coins: 420, completedTowers: 0, link }), /420닢까지 올라갔어요/);
assert.match(getShareMessage({ coins: 1200, completedTowers: 2, link }), /2개 완성하고, 지금 1,200닢째/);
assert.match(getShareMessage({ coins: 0, completedTowers: 0, link }), /쌓기 시작했어요/);
assert.ok(getShareMessage({ coins: 10, completedTowers: 0, link }).endsWith(link));

// 카드 저장 상태: 깨진 값은 처음 상태로
assert.deepEqual(parseGrowthPromptState(null), createGrowthPromptState());
assert.deepEqual(parseGrowthPromptState('{oops'), createGrowthPromptState());
assert.deepEqual(parseGrowthPromptState('{"done":["shortcut","bogus"],"lastShownDate":"2026-12-17"}'), {
  done: ['shortcut'],
  lastShownDate: '2026-12-17',
});

const fresh = createGrowthPromptState();
const base = { state: fresh, today: '2026-12-17', sawResultThisSession: true, notificationAvailable: true, shownToday: null };

// 열자마자는 안 띄운다. 결과를 본 뒤 바로가기부터.
assert.equal(pickGrowthPrompt({ ...base, sawResultThisSession: false }), null);
assert.equal(pickGrowthPrompt(base), 'shortcut');

// 오늘 이미 보여줬으면 그 카드를 유지하고, 닫으면 같은 날 다른 카드는 안 띄운다.
const shown = markGrowthPromptShown(fresh, '2026-12-17');
assert.equal(pickGrowthPrompt({ ...base, state: shown, shownToday: 'shortcut' }), 'shortcut');
const closed = markGrowthPromptDone(shown, 'shortcut');
assert.equal(pickGrowthPrompt({ ...base, state: closed, shownToday: 'shortcut' }), null);
assert.equal(pickGrowthPrompt({ ...base, state: closed }), null);
// 다시 열어도(같은 날) 안 띄운다.
assert.equal(pickGrowthPrompt({ ...base, state: shown }), null);

// 다음 날, 결과를 본 뒤 알림 동의 카드
assert.equal(pickGrowthPrompt({ ...base, state: closed, today: '2026-12-18' }), 'notification');
assert.equal(pickGrowthPrompt({ ...base, state: closed, today: '2026-12-18', notificationAvailable: false }), null);
assert.equal(pickGrowthPrompt({ ...base, state: closed, today: '2026-12-18', sawResultThisSession: false }), null);

// 둘 다 끝내면 더는 없음
const allDone = markGrowthPromptDone(closed, 'notification');
assert.equal(pickGrowthPrompt({ ...base, state: allDone, today: '2026-12-19' }), null);
assert.equal(markGrowthPromptDone(allDone, 'notification'), allDone);

// 템플릿 코드가 비면 알림 카드 숨김
assert.equal(isNotificationTemplateConfigured(''), false);
assert.equal(isNotificationTemplateConfigured('  '), false);
assert.equal(isNotificationTemplateConfigured(undefined), false);
assert.equal(isNotificationTemplateConfigured('money-top-reminder'), true);

console.log('growth tests passed');
