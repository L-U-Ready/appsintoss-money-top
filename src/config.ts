import { isPromotionConfigured } from './promotion';

// 값은 빌드할 때 .env에서 들어간다 (.env.example 참고). 비어 있으면 해당 기능은 출시 빌드에서 숨는다.
export const REWARDED_AD_GROUP_ID = (import.meta.env.VITE_REWARDED_AD_GROUP_ID ?? '').trim();
export const FEED_AD_GROUP_ID = (import.meta.env.VITE_FEED_AD_GROUP_ID ?? '').trim();
export const BANNER_AD_GROUP_ID = (import.meta.env.VITE_BANNER_AD_GROUP_ID ?? '').trim();
export const CONTACTS_VIRAL_MODULE_ID = (import.meta.env.VITE_CONTACTS_VIRAL_MODULE_ID ?? '').trim();
export const PROMOTION_CODE = (import.meta.env.VITE_PROMOTION_CODE ?? '').trim();
export const PROMOTION_REWARD_AMOUNT = Number(import.meta.env.VITE_PROMOTION_REWARD_AMOUNT ?? 0);

export function hasRewardedAdGroupId() {
  return REWARDED_AD_GROUP_ID.length > 0;
}

export function hasFeedAdGroupId() {
  return FEED_AD_GROUP_ID.length > 0;
}

export function hasBannerAdGroupId() {
  return BANNER_AD_GROUP_ID.length > 0;
}

export function hasContactsViralModuleId() {
  return CONTACTS_VIRAL_MODULE_ID.length > 0;
}

/** 프로모션 코드와 지급 금액이 둘 다 있어야 '토스 포인트 받기'를 보여준다. */
export function hasPromotionCode() {
  return isPromotionConfigured(PROMOTION_CODE, PROMOTION_REWARD_AMOUNT);
}

// 기능성 알림(스마트 발송) 템플릿 코드. 비면 알림 동의 카드가 숨는다.
export const NOTIFICATION_TEMPLATE_CODE = (import.meta.env.VITE_NOTIFICATION_TEMPLATE_CODE ?? '').trim();
// 공유 미리보기(OG) 이미지 주소(출시: L-U-Ready/appsintoss-og의 og/money-top.png). 비면 growth.ts의 기본 주소(레포의 1200x600 원본)를 쓴다.
export const SHARE_OG_IMAGE_URL = (import.meta.env.VITE_SHARE_OG_IMAGE_URL ?? '').trim();
