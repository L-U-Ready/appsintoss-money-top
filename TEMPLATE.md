# 미니앱 공통 템플릿 정리

동전쌓기(money-top)와 돈 항아리(money-jar)는 같은 뼈대 위에 테마만 다르다. 다음 미니앱을 빨리 만들려면 아래 공통 부분을 템플릿으로 뽑고, 앱마다 다른 부분만 바꾼다.

## 먼저 볼 정책 두 가지

템플릿으로 앱을 찍어낼 때 걸리는 정책이다 (앱인토스 서비스 오픈 정책 2-1, 2-2).

- **같은 워크스페이스에 핵심 기능이 비슷한 앱을 여러 개 낼 수 없다.** 테마·주제·스타일만 다르면 별도 미니앱으로 인정하지 않고, 검수에서 구조 유사도가 높으면 반려될 수 있다. 동전쌓기와 돈 항아리는 같은 워크스페이스(아이콘 URL의 30535)에 있고 둘 다 '시간이 지나면 재화가 쌓이고, 광고로 가속하고, 목표를 채우면 판다' 구조다. 템플릿은 SDK 래퍼·광고·프로모션 같은 **배관**을 재사용하는 데 쓰고, 핵심 기능(무엇을 하는 앱인지)은 앱마다 달라야 한다.
- **같은 워크스페이스의 다른 미니앱으로 이동시키거나 유도할 수 없다.** 그래서 '이 제작자의 다른 미니앱' 영역은 앱 안 링크·배너로 만들지 않는다. 대신 콘솔의 **제작자 이름**을 정해 두면 사용자가 미니앱 상세 화면에서 이름을 눌러 같은 제작자의 다른 미니앱을 볼 수 있다(워크스페이스 단위로 모든 미니앱에 붙는다). 템플릿에는 이 영역의 자리를 두지 않는다.

## 공통으로 뽑을 모듈

| 모듈 | 동전쌓기 파일 | 하는 일 | 앱마다 바꾸는 값 |
| --- | --- | --- | --- |
| 앱 이름표 | `src/app-identity.ts` | 저장 키 접두어, 재화 이름, 이벤트 키 | 전부 |
| 설정 | `src/config.ts`, `.env.example` | 광고 그룹 ID, 프로모션 코드·금액, 공유 모듈 ID를 `.env`에서 읽음 | `.env` 값 |
| SDK 래퍼 | `src/ait.ts`, `src/sdk-support.ts`, `src/storage.ts` | 프레임워크 지연 로드, `isSupported()` 예외 가드, 사용자 해시, Storage, 타임아웃 | 없음 |
| 보상형 광고 | `src/rewarded-ad.ts`, `src/ad-errors.ts` | 미리 로드, 1005 숨김(6시간 기억), 1003·오류 백오프(30초→10분), failedToShow 재로드, `userEarnedReward`에서만 보상 | 없음 |
| 배너 광고 | `ait.ts`의 `attachBannerAd`, `App.tsx`의 `TossBannerAd` | 초기화 실패·no-fill·렌더 실패(1005)면 영역을 숨김 | 배치 위치 |
| 화면 약속 결정 | `src/reward-offer.ts` | 광고 ID·1005·프로모션 유무에 따라 버튼·문구를 고름 | 문구 |
| 프로모션 지급·중단 | `src/promotion.ts`, `ait.ts`의 `grantPromotionPoint` | `grantPromotionReward`, 4100/4104/4105/4108/4109면 6시간 중단(코드를 바꾸면 즉시 해제), `TEST_` 코드는 테스트 지급으로 표시 | 재화 이름(자동) |
| 출석 | `src/check-in.ts`, `rewards.ts`의 `claimDailyCheckIn` | 하루 한 번, 3·5·7일째 보너스 | 금액 |
| 전환 이벤트 | `src/conversion-events.ts`, `ait.ts`의 `trackConversionEvent` | `eventLog`로 목표 도달·지급 시작/완료/차단·광고 시청 기록 | 그릇 이름(`tower`, `jar`) |
| 공유 | `ait.ts`의 `startFriendInvite` | `contactsViral`의 `sendViral`에서만 보상, 모듈 ID가 없으면 줄을 숨김 | 보상 금액 |
| 자연 유입 | `src/growth.ts`, `ait.ts`의 `shareAppLink`·`requestNotificationAgreement` | 공유 링크(`Share.createLink`+OG 이미지, `?from=share` 진입 안내), 결과를 본 뒤 하루 한 번 홈 화면 바로가기·알림 동의 카드 | 딥링크 slug, OG 이미지, 알림 템플릿 코드 |
| 빌드 | `apps-in-toss.config.ts`, `vite.config.ts`, `package.json` | SDK 3.13, `tsc -b && vite build && ait build`, AIT Devtools | `appName`, `primaryColor` |

앱마다 따로 쓰는 것: `rewards.ts`(재화 상태와 규칙), `reward-events.ts`(랜덤 이벤트), `App.tsx`의 화면, `styles.css`.

### 돈 항아리와 다른 점 (템플릿으로 합칠 때 동전쌓기 쪽을 기준으로)

- 돈 항아리는 광고가 `dismissed`만 와도 보상한다. SDK 문서는 `userEarnedReward`를 받았을 때만 보상하라고 한다. 동전쌓기는 문서대로 한다.
- 돈 항아리에는 1005/1003 처리, 광고 미리 로드, 배너 숨김이 없다. 12/26 이후 자연 유입 500명 미만이면 필요하다.
- 돈 항아리는 프로모션 코드가 없을 때 출시 빌드에서도 '.env에 VITE_PROMOTION_CODE…' 토스트가 뜬다. 동전쌓기는 개발 안내를 `import.meta.env.DEV` 안에 두어 출시 번들에서 뺀다.
- 동전쌓기는 `getAnonymousKey` 타임아웃이 1.2초였다(느린 기기에서 사용자 상태가 갈라짐). 지금은 돈 항아리와 같은 15초.

## 뽑는 순서 (제안)

1. 위 공통 모듈을 `template/` 레포(또는 GitHub template repository)로 옮긴다. 순수 모듈은 이미 SDK를 직접 import하지 않아 그대로 옮길 수 있다(`app-identity.ts`만 읽음).
2. 돈 항아리를 이 모듈로 갈아 끼운다(위 '다른 점'이 같이 고쳐진다).
3. 새 앱은 템플릿에서 시작해 아래 체크리스트만 채운다.

## 새 앱 체크리스트

### 콘솔
- [ ] 앱 정보: 앱 이름, 아이콘(600×600 각진 정사각형), 부제, 검색 키워드. SDK 3.x는 이름·아이콘을 콘솔에서 가져온다(설정 파일에 넣지 않음). 화면 안 제목·`index.html`의 `<title>`도 콘솔 이름과 똑같이.
- [ ] 제작자 이름(워크스페이스 단위, 한 번만)
- [ ] 미니앱 slug 확인 → `apps-in-toss.config.ts`의 `appName`
- [ ] 같은 워크스페이스의 기존 앱과 핵심 기능이 겹치지 않는지 (정책 2-1)

### 코드
- [ ] `apps-in-toss.config.ts`: `appName`(= 콘솔 slug), `brand.primaryColor`
- [ ] `package.json`의 `name`
- [ ] `src/app-identity.ts`: `APP_STORAGE_PREFIX`(출시 뒤에는 바꾸지 말 것), `CURRENCY_NAME`, `CONTAINER_EVENT_KEY`
- [ ] 테마: `styles.css` 색, `index.html`의 `theme-color`와 `<title>`, 캐릭터·아이콘
- [ ] 재화 규칙: `rewards.ts`(목표, 단계), `reward-events.ts`(적립 속도, 이벤트), `check-in.ts`(출석 금액)
- [ ] 이벤트 문구: `reward-offer.ts`(판매 카드), `App.tsx`의 이벤트·토스트 문구, `promotion.ts` 실패 문구(재화 이름은 자동)
- [ ] 테스트: `tests/*`의 기대 문구·키

### `.env` (출시 빌드 전에)
- [ ] `VITE_REWARDED_AD_GROUP_ID`, `VITE_FEED_AD_GROUP_ID`, `VITE_BANNER_AD_GROUP_ID`: 콘솔 > 인앱 광고에서 만든 광고 그룹 ID. 비우면 광고 기능이 숨는다. 자연 유입 500명 전에는 광고 그룹을 만들 수 없다.
- [ ] `VITE_PROMOTION_CODE`, `VITE_PROMOTION_REWARD_AMOUNT`: 콘솔 > 프로모션. 둘 다 있어야 '토스 포인트 받기'가 보인다. 먼저 `TEST_` 코드로 QR 테스트 → 비즈머니 충전 → 실제 코드로 교체.
- [ ] `VITE_CONTACTS_VIRAL_MODULE_ID`: 콘솔 > 공유 리워드. 비우면 공유 줄이 숨는다.

### 출시 전 확인
- [ ] `npm test`, `npm run build`(= `tsc -b && vite build && ait build`)
- [ ] `npm run dev` → AIT Devtools: Ads 탭 '강제 no fill', `__ait.patch('failureModes', { sdkLine: '3.x', loadFullScreenAd: 1005 })`로 광고 실패 흐름
- [ ] 출시 번들에 개발 문구가 없는지: `grep -c '\[개발\]\|VITE_' dist/assets/*.js`가 0
- [ ] 콘솔 QR로 토스앱에서 광고·프로모션(TEST_ 코드)·공유 확인
