import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bell, CalendarCheck, Gift, Megaphone, Share2, Smartphone, Sparkles, X } from 'lucide-react';
import { Badge, Button, FixedBottomCTA, List, ListRow } from '@toss/tds-mobile';
import {
  attachBannerAd,
  getRewardedAdController,
  getUserHash,
  grantPromotionPoint,
  isNotificationAgreementAvailable,
  requestNotificationAgreement,
  shareAppLink,
  showRewardedAd,
  startFriendInvite,
  trackConversionEvent,
  trackGrowthEvent,
} from './ait';
import { CoinBuddy } from './CoinBuddy';
import { getNextCheckInBonusLabel, getDailyCheckInRewardAmount, isDailyCheckInAvailable } from './check-in';
import {
  BANNER_AD_GROUP_ID,
  CONTACTS_VIRAL_MODULE_ID,
  FEED_AD_GROUP_ID,
  hasBannerAdGroupId,
  hasContactsViralModuleId,
  hasFeedAdGroupId,
  hasPromotionCode,
  hasRewardedAdGroupId,
  NOTIFICATION_TEMPLATE_CODE,
  PROMOTION_CODE,
  PROMOTION_REWARD_AMOUNT,
  REWARDED_AD_GROUP_ID,
  SHARE_OG_IMAGE_URL,
} from './config';
import {
  getShareMessage,
  getSharePath,
  GROWTH_PROMPT_STORAGE_KEY,
  isNotificationTemplateConfigured,
  isShareEntry,
  markGrowthPromptDone,
  markGrowthPromptShown,
  parseGrowthPromptState,
  pickGrowthPrompt,
  resolveOgImageUrl,
  type GrowthPrompt,
  type GrowthPromptState,
} from './growth';
import {
  getProgressReachedEventKey,
  getProgressReachedStorageKey,
  PROGRESS_REACHED_EVENT,
} from './conversion-events';
import {
  formatWaitLabel,
  getBuddyMood,
  getHomeAction,
  getHomeHeadline,
  getTowerLayerCount,
  type BuddyMood,
  type HomeAction,
} from './home-screen';
import {
  createPromotionSuspension,
  describePromotionFailure,
  isPromotionSuspended,
  parsePromotionSuspension,
  PROMOTION_SUSPENSION_STORAGE_KEY,
  type PromotionSuspension,
} from './promotion';
import {
  areAdFeaturesVisible,
  getRewardedAdMode,
  getTowerSaleCopy,
  getTowerSaleReward,
  getTowerSoldCopy,
  shouldProceedAfterAd,
} from './reward-offer';
import type { RewardedAdStatus } from './rewarded-ad';
import { getPersistedValue, setPersistedValue } from './storage';
import {
  claimAccumulatedCoins,
  claimDailyCheckIn,
  exchangeTowerForReward,
  getCurrentApprenticeEvent,
  getGoldenFloorCoins,
  getNextCoinRemainingMs,
  getPendingCoins,
  getTeachingBonus,
  getTodayKey,
  getTowerBreakRemainingCount,
  getTowerLevels,
  getTowerSteadyRemainingMinutes,
  grantReward,
  isTowerSteady,
  loadRewardState,
  receiveMastersTeaching,
  recordPromotionPointReward,
  RewardReason,
  RewardState,
  steadyTowerWithAd,
} from './rewards';

type Toast = {
  title: string;
  description: string;
};

const isDev = import.meta.env.DEV;
const rewardedAdMode = getRewardedAdMode(hasRewardedAdGroupId(), isDev);
const CELEBRATE_MS = 2600;
// 공유 링크(intoss://money-top?from=share)로 들어왔는지. 앱을 열 때 한 번만 읽는다.
const openedFromShare = typeof window !== 'undefined' && isShareEntry(window.location.search);

export default function App() {
  const [state, setState] = useState<RewardState | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [now, setNow] = useState(Date.now());
  const [celebrateUntil, setCelebrateUntil] = useState(0);
  const [goldenFloorPreviewCoins, setGoldenFloorPreviewCoins] = useState<number | null>(null);
  const [promotionSuspension, setPromotionSuspension] = useState<PromotionSuspension | null>(null);
  const [adStatus, setAdStatus] = useState<RewardedAdStatus | 'unsupported' | null>(null);
  const trackedProgressReachedRef = useRef<string | null>(null);
  // 자연 유입 장치: 이번 실행에서 결과(동전 쌓기)를 본 뒤에만 바로가기·알림 카드를 띄운다.
  const [sawResult, setSawResult] = useState(false);
  const [growthPrompts, setGrowthPrompts] = useState<GrowthPromptState | null>(null);
  const [shownPrompt, setShownPrompt] = useState<GrowthPrompt | null>(null);
  const [notificationAvailable, setNotificationAvailable] = useState(false);

  useEffect(() => {
    getPersistedValue(GROWTH_PROMPT_STORAGE_KEY)
      .catch(() => null)
      .then((raw) => setGrowthPrompts(parseGrowthPromptState(raw)));

    if (isNotificationTemplateConfigured(NOTIFICATION_TEMPLATE_CODE)) {
      isNotificationAgreementAvailable().then(setNotificationAvailable, () => setNotificationAvailable(false));
    }

    if (openedFromShare) {
      void trackGrowthEvent('share_link_opened');
    }
  }, []);

  const growthPrompt =
    growthPrompts == null
      ? null
      : pickGrowthPrompt({
          state: growthPrompts,
          today: getTodayKey(),
          sawResultThisSession: sawResult,
          notificationAvailable,
          shownToday: shownPrompt,
        });

  // 카드를 처음 띄우는 순간 오늘 보여줬다고 저장한다(하루에 카드 하나).
  useEffect(() => {
    if (growthPrompt == null || shownPrompt != null || growthPrompts == null) {
      return;
    }

    const next = markGrowthPromptShown(growthPrompts, getTodayKey());
    setShownPrompt(growthPrompt);
    setGrowthPrompts(next);
    void saveGrowthPrompts(next);
    void trackGrowthEvent('growth_prompt_shown', { prompt: growthPrompt });
  }, [growthPrompt, shownPrompt, growthPrompts]);

  useEffect(() => {
    getUserHash().then(async (userHash) => {
      setState(await loadRewardState(userHash));
    });
  }, []);

  // 보상형 광고를 미리 불러 둔다. 12/26 이후 1005(제한된 지면)면 누르기 전에 광고 버튼이 숨는다.
  useEffect(() => {
    if (rewardedAdMode !== 'live') {
      return;
    }

    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    getRewardedAdController(REWARDED_AD_GROUP_ID).then((controller) => {
      if (cancelled) {
        return;
      }

      if (controller == null) {
        setAdStatus('unsupported');
        return;
      }

      setAdStatus(controller.getStatus());
      unsubscribe = controller.subscribe(setAdStatus);
      controller.preload();
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!hasPromotionCode()) {
      return;
    }

    getPersistedValue(PROMOTION_SUSPENSION_STORAGE_KEY).then((raw) => {
      const saved = parsePromotionSuspension(raw);

      if (saved == null) {
        return;
      }

      if (isPromotionSuspended(saved, PROMOTION_CODE)) {
        setPromotionSuspension(saved);
        return;
      }

      // 프로모션 코드가 바뀌었거나 재시도 시간이 지났으면 기록을 지우고 다시 시도한다.
      void setPersistedValue(PROMOTION_SUSPENSION_STORAGE_KEY, '');
    });
  }, []);

  useEffect(() => {
    if (state == null) {
      return;
    }

    const eventKey = getProgressReachedEventKey({
      coins: state.coins,
      goal: state.towerGoal,
      completedCount: state.completedTowers,
    });
    if (eventKey == null || trackedProgressReachedRef.current === eventKey) {
      return;
    }

    trackedProgressReachedRef.current = eventKey;
    const storageKey = getProgressReachedStorageKey(state.userHash);
    try {
      if (localStorage.getItem(storageKey) === eventKey) {
        return;
      }

      localStorage.setItem(storageKey, eventKey);
    } catch {
      // 저장하지 못하면 이번 실행에서만 중복을 막는다.
    }

    void trackConversionEvent(PROGRESS_REACHED_EVENT, {
      coins: state.coins,
      goal: state.towerGoal,
      completedCount: state.completedTowers,
    });
  }, [state]);

  // 제목과 버튼이 남은 시간을 초 단위로 보여주므로 1초마다 다시 그린다.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (toast == null) {
      return;
    }

    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const pendingCoins = useMemo(() => {
    if (state == null) {
      return 0;
    }

    return getPendingCoins(state, now);
  }, [state, now]);

  const nextCoinRemainingMs = useMemo(() => {
    if (state == null) {
      return 0;
    }

    return getNextCoinRemainingMs(state, now);
  }, [state, now]);

  if (state == null) {
    return (
      <main className="app app--loading">
        <CoinBuddy mood="idle" size={88} />
      </main>
    );
  }

  const apprenticeEvent = getCurrentApprenticeEvent(state, now);
  const towerSteady = isTowerSteady(state, now);
  const adFeaturesVisible = areAdFeaturesVisible(rewardedAdMode, adStatus, isDev);
  const eventCopy = getEventCopy(apprenticeEvent, towerSteady, state, now, adFeaturesVisible);
  const promotionSuspended = isPromotionSuspended(promotionSuspension, PROMOTION_CODE, now);
  const saleReward = getTowerSaleReward({
    promotionConfigured: hasPromotionCode(),
    promotionSuspended,
    promotionAmount: PROMOTION_REWARD_AMOUNT,
  });
  const saleCopy = getTowerSaleCopy({
    reward: saleReward,
    adMode: adFeaturesVisible ? rewardedAdMode : 'off',
    goalLabel: formatCoin(state.towerGoal),
    breakRemainingCount: getTowerBreakRemainingCount(state),
  });
  const todayKey = getTodayKey();
  const checkInAvailable = isDailyCheckInAvailable(state, todayKey);
  const checkInAmount = getDailyCheckInRewardAmount(state.streak);
  const shareVisible = hasContactsViralModuleId() || isDev;
  const homeAction = getHomeAction({
    coins: state.coins,
    goal: state.towerGoal,
    canSell: saleCopy.canSell,
    pendingCoins,
    checkInAvailable,
  });
  const headline = getHomeHeadline({
    action: homeAction,
    pendingLabel: formatCoin(pendingCoins),
    checkInLabel: formatCoin(checkInAmount),
    waitLabel: formatWaitLabel(nextCoinRemainingMs),
    saleTitle: saleCopy.title,
    saleDescription: saleCopy.description,
    saleButtonLabel: saleCopy.buttonLabel,
  });
  const buddyMood = getBuddyMood({
    action: homeAction,
    celebrating: now < celebrateUntil,
    troubled: eventCopy?.tone === 'trouble',
  });
  const bonusOnTop = state.teachingBonus > 0 || apprenticeEvent === 'masters_praise';

  const celebrate = () => {
    setCelebrateUntil(Date.now() + CELEBRATE_MS);
    setSawResult(true);
  };

  const closeGrowthPrompt = (prompt: GrowthPrompt, reason: string) => {
    if (growthPrompts == null) {
      return;
    }

    const next = markGrowthPromptDone(growthPrompts, prompt);
    setGrowthPrompts(next);
    void saveGrowthPrompts(next);
    void trackGrowthEvent('growth_prompt_closed', { prompt, reason });
  };

  const agreeNotification = async () => {
    const outcome = await requestNotificationAgreement(NOTIFICATION_TEMPLATE_CODE);
    void trackGrowthEvent('notification_agreement_result', { outcome });
    if (outcome === 'unavailable') {
      setToast({ title: '지금은 알림을 켤 수 없어요', description: '토스앱을 업데이트하면 켤 수 있어요.' });
      closeGrowthPrompt('notification', 'unavailable');
      return;
    }

    closeGrowthPrompt('notification', outcome);
    if (outcome === 'agreed') {
      setToast({ title: '알림을 켰어요', description: '매일 저녁 7시에 모인 은동전을 알려 드릴게요.' });
    }
  };

  const shareTowerHeight = async () => {
    const result = await shareAppLink({
      path: getSharePath(),
      ogImageUrl: resolveOgImageUrl(SHARE_OG_IMAGE_URL),
      buildMessage: (link) =>
        getShareMessage({ coins: state.coins, completedTowers: state.completedTowers, link }),
    });
    void trackGrowthEvent('share_link_sent', { shared: result.shared, coins: state.coins });
    if (!result.shared) {
      setToast({ title: '지금은 공유할 수 없어요', description: '잠시 뒤 다시 해 주세요.' });
    } else if (result.isMock && import.meta.env.DEV) {
      setToast({ title: '[개발] 공유 시트 대신 통과했어요', description: getSharePath() });
    }
  };

  const runAction = async (actionName: string, action: () => Promise<void>) => {
    if (busyAction != null) {
      return;
    }

    setBusyAction(actionName);
    try {
      await action();
    } catch {
      setToast({
        title: '처리하지 못했어요',
        description: '잠시 뒤 다시 해 주세요.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const claimCoins = async () => {
    const result = await claimAccumulatedCoins(state);
    setState(result.state);
    if (result.claimed > 0) {
      celebrate();
    }
    setToast(
      result.claimed > 0
        ? { title: `은동전 ${formatCoin(result.claimed)}을 쌓았어요`, description: '조금 지나면 다시 준비돼요.' }
        : { title: '아직 받을 은동전이 없어요', description: '조금만 기다려 주세요.' },
    );
  };

  const receiveTeachingWithAd = async () => {
    const ad = await playRewardedAd('masters_teaching', false);
    if (!ad) {
      return;
    }

    const next = await receiveMastersTeaching(state);
    setState(next);
    celebrate();
    setToast({
      title: '보너스 동전을 받았어요',
      description: `다음에 은동전을 받을 때 ${formatCoin(getTeachingBonus())}이 더 쌓여요.`,
    });
  };

  const openGoldenFloor = async () => {
    if (state.openedGoldenFloorToday) {
      setToast({
        title: '오늘 황금층은 이미 열었어요',
        description: '내일 다시 열 수 있어요.',
      });
      return;
    }

    if (goldenFloorPreviewCoins == null) {
      const previewCoins = getGoldenFloorCoins();
      setGoldenFloorPreviewCoins(previewCoins);
      setToast({
        title: `황금층에서 ${formatCoin(previewCoins)}을 찾았어요`,
        description: adFeaturesVisible ? '광고를 보면 받을 수 있어요.' : '한 번 더 누르면 받아요.',
      });
      return;
    }

    const ad = await playRewardedAd('golden_floor', true);
    if (!ad) {
      return;
    }

    const result = await grantReward(state, {
      reason: 'golden_floor',
      rewardKey: `${getTodayKey()}:golden_floor`,
      amount: goldenFloorPreviewCoins,
    });

    setState(result.state);
    setGoldenFloorPreviewCoins(null);
    celebrate();
    setToast({
      title: `황금 동전 ${formatCoin(goldenFloorPreviewCoins)}을 쌓았어요`,
      description: '내일 또 열 수 있어요.',
    });
  };

  const steadyTower = async () => {
    const ad = await playRewardedAd('steady_tower', false);
    if (!ad) {
      return;
    }

    const next = await steadyTowerWithAd(state);
    setState(next);
    celebrate();
    setToast({
      title: '탑을 단단히 붙잡았어요',
      description: '1시간 동안 탑이 흔들리지 않아요.',
    });
  };

  const inviteFriend = async () => {
    if (!hasContactsViralModuleId()) {
      // 출시 빌드에서는 이 줄이 숨어 있어 여기 오지 않는다. 안내 문구도 출시 번들에서 빠진다.
      if (import.meta.env.DEV) {
        setToast({
          title: '[개발] 공유 모듈 ID가 없어요',
          description: '.env에 VITE_CONTACTS_VIRAL_MODULE_ID를 넣으면 공유 리워드가 연결돼요.',
        });
      }
      return;
    }

    const reward = await startFriendInvite(CONTACTS_VIRAL_MODULE_ID);
    const coins = Number(reward.amount) || 0;
    if (!reward.completed || coins <= 0) {
      setToast({
        title: '알리기가 끝나지 않았어요',
        description: '친구에게 보내기를 마치면 동전을 받아요.',
      });
      return;
    }

    const result = await grantReward(state, {
      reason: 'friend_invite',
      rewardKey: `${getTodayKey()}:friend_invite`,
      amount: coins,
    });

    setState(result.state);
    if (result.granted) {
      celebrate();
    }
    setToast({
      title: result.granted ? `알리기 보너스 ${formatCoin(coins)}` : '오늘 알리기 보너스는 이미 받았어요',
      description: reward.isMock ? '브라우저에서는 테스트 보상으로 처리했어요.' : '친구에게 잘 보냈어요.',
    });
  };

  const checkIn = async () => {
    const result = await claimDailyCheckIn(state, todayKey);
    setState(result.state);
    if (result.checkedIn) {
      celebrate();
    }
    setToast(
      !result.checkedIn
        ? { title: '오늘은 이미 출석했어요', description: '내일 다시 와 주세요.' }
        : result.claimed > 0
          ? { title: `출석 동전 ${formatCoin(result.claimed)}을 쌓았어요`, description: `${state.streak}일째 출석이에요.` }
          : { title: '출석했어요', description: '탑이 다 차서 동전은 탑을 판 뒤에 쌓을 수 있어요.' },
    );
  };

  const exchangeTower = async () => {
    if (state.coins < state.towerGoal) {
      setToast({ title: '아직 탑이 덜 쌓였어요', description: '은동전을 더 모으면 탑을 팔 수 있어요.' });
      return;
    }

    const conversionParams = {
      rewardKind: saleReward.kind,
      coins: state.coins,
      goal: state.towerGoal,
      completedCount: state.completedTowers,
    };

    // 프로모션이 멈춘 동안에는 광고부터 태우지 않는다.
    if (saleReward.kind === 'toss_point_paused' && promotionSuspension != null) {
      const blocked = describePromotionFailure(promotionSuspension.errorCode);
      await trackConversionEvent('reward_claim_blocked', {
        ...conversionParams,
        errorCode: promotionSuspension.errorCode,
        suspended: true,
        beforeAd: true,
      });
      setToast({ title: blocked.title, description: blocked.description });
      return;
    }

    await trackConversionEvent('reward_claim_started', conversionParams);

    const ad = await playRewardedAd('tower_sale', true);
    if (!ad) {
      return;
    }

    let promotionKey: string | null = null;
    let testPayout = false;
    if (saleReward.kind === 'toss_point') {
      const promotion = await grantPromotionPoint(PROMOTION_CODE, saleReward.amount);
      if (!promotion.granted) {
        const failure = describePromotionFailure(promotion.errorCode, promotion.message);
        await trackConversionEvent('reward_claim_blocked', {
          ...conversionParams,
          errorCode: promotion.errorCode ?? null,
          suspended: failure.suspended,
          beforeAd: false,
        });

        if (failure.suspended && promotion.errorCode != null) {
          const suspension = createPromotionSuspension(PROMOTION_CODE, promotion.errorCode, new Date().toISOString());
          setPromotionSuspension(suspension);
          await setPersistedValue(PROMOTION_SUSPENSION_STORAGE_KEY, JSON.stringify(suspension));
        }

        // 탑은 그대로 둔다. 다시 열리면 모아둔 탑으로 바로 받을 수 있다.
        setToast({ title: failure.title, description: failure.description });
        return;
      }

      promotionKey = promotion.key;
      // 테스트 프로모션 코드나 개발 서버 mock이면 실제 포인트가 오가지 않으므로 그대로 알려준다.
      testPayout = promotion.isTest || promotion.isMock;
      if (promotionSuspension != null) {
        setPromotionSuspension(null);
        await setPersistedValue(PROMOTION_SUSPENSION_STORAGE_KEY, '');
      }
    }

    const result = await exchangeTowerForReward(state);
    const nextState =
      result.exchanged && promotionKey != null && saleReward.kind === 'toss_point'
        ? await recordPromotionPointReward(result.state, saleReward.amount, promotionKey)
        : result.state;
    setState(nextState);

    if (!result.exchanged) {
      setToast({ title: '아직 탑이 덜 쌓였어요', description: '은동전을 더 모으면 탑을 팔 수 있어요.' });
      return;
    }

    await trackConversionEvent('reward_claim_completed', {
      ...conversionParams,
      completedCount: state.completedTowers + 1,
      broke: result.broke,
      testPayout,
    });
    celebrate();
    setToast(getTowerSoldCopy({ reward: saleReward, broke: result.broke, testPayout }));
  };

  /**
   * 보상형 광고를 띄운다. true면 다음 단계로 진행한다.
   * allowWithoutAd: 광고를 띄울 수 없을 때(ID 없음, 1005, 재고 부족, 오류)도 진행해야 하는 기능.
   */
  const playRewardedAd = async (placement: string, allowWithoutAd: boolean) => {
    if (!adFeaturesVisible) {
      return allowWithoutAd;
    }

    if (import.meta.env.DEV && rewardedAdMode === 'dev-skip') {
      // 개발 서버에서만 온다. 출시 빌드에서 ID가 없으면 adFeaturesVisible이 false다.
      setToast({ title: '[개발] 광고 그룹 ID 없이 진행해요', description: '.env에 VITE_REWARDED_AD_GROUP_ID를 넣으면 실제 광고가 떠요.' });
      return true;
    }

    await trackConversionEvent('ad_watch_for_reward_started', { placement, adGroupId: REWARDED_AD_GROUP_ID });
    const { outcome, isMock } = await showRewardedAd(REWARDED_AD_GROUP_ID);

    if (outcome === 'earned') {
      await trackConversionEvent('ad_watch_for_reward_completed', {
        placement,
        adGroupId: REWARDED_AD_GROUP_ID,
        isMock,
      });
    }

    if (shouldProceedAfterAd(outcome, allowWithoutAd)) {
      return true;
    }

    setToast(
      outcome === 'not_earned'
        ? { title: '광고를 끝까지 보면 받을 수 있어요', description: '다시 눌러 광고를 끝까지 봐 주세요.' }
        : { title: '지금은 광고를 볼 수 없어요', description: '잠시 뒤에 다시 해 주세요.' },
    );
    return false;
  };

  const primaryHandlers: Record<HomeAction, (() => Promise<void>) | null> = {
    sell: exchangeTower,
    sell_paused: null,
    claim: claimCoins,
    check_in: checkIn,
    wait: null,
  };
  const primaryHandler = primaryHandlers[homeAction];

  const goldenFloorDescription = state.openedGoldenFloorToday
    ? '오늘은 열었어요. 내일 또 열 수 있어요'
    : goldenFloorPreviewCoins != null
      ? `${formatCoin(goldenFloorPreviewCoins)}을 찾았어요`
      : '하루 한 번 보너스 동전을 찾아요';
  const goldenFloorLabel = state.openedGoldenFloorToday
    ? '열었어요'
    : goldenFloorPreviewCoins == null
      ? '열어 보기'
      : adFeaturesVisible
        ? '광고 보고 받기'
        : '받기';

  return (
    <main className="app">
      {state.completedTowers > 0 ? (
        <div className="homeTop">
          <span className="towerCount">완성한 탑 {state.completedTowers}개</span>
        </div>
      ) : null}

      {openedFromShare && !sawResult ? (
        <section className="shareWelcome" aria-live="polite">
          <Megaphone size={20} aria-hidden="true" />
          <span>친구가 보낸 동전쌓기예요. 아래 버튼으로 바로 시작해 보세요.</span>
        </section>
      ) : null}

      <section className="headline">
        <h1>
          {headline.before}
          <em>{headline.strong}</em>
          {headline.after}
        </h1>
        <p>{headline.description}</p>
      </section>

      <TowerStage
        coins={state.coins}
        goal={state.towerGoal}
        mood={buddyMood}
        bonusOnTop={bonusOnTop}
        coinWaiting={homeAction === 'claim'}
      />

      <section className="progressLine" aria-label="동전탑 진행">
        <p>
          <b>{formatCoin(state.coins)}</b>
          <span> / {formatCoin(state.towerGoal)}</span>
        </p>
        <span className="progressRemain">
          {state.coins >= state.towerGoal ? '다 쌓았어요' : `${formatCoin(state.towerGoal - state.coins)} 남았어요`}
        </span>
      </section>

      {eventCopy != null ? (
        <section className={`eventNotice eventNotice--${eventCopy.tone}`} aria-live="polite">
          <CoinBuddy mood={eventCopy.tone === 'trouble' ? 'wobble' : 'joy'} size={52} />
          <div className="eventText">
            <strong>{eventCopy.title}</strong>
            <span>{eventCopy.description}</span>
          </div>
          {eventCopy.actionLabel != null ? (
            <Button
              size="medium"
              variant="weak"
              disabled={busyAction != null}
              loading={busyAction === 'steady'}
              onClick={() => runAction('steady', steadyTower)}
            >
              {eventCopy.actionLabel}
            </Button>
          ) : null}
        </section>
      ) : null}

      {growthPrompt === 'shortcut' ? (
        <GrowthCard
          icon={<Smartphone size={22} />}
          title="홈 화면에 추가하면 바로 들어올 수 있어요"
          description="오른쪽 위 ⋯ 를 누르고 '홈 화면에 추가'를 골라 주세요."
          onClose={() => closeGrowthPrompt('shortcut', 'close')}
          primary={{ label: '알겠어요', onClick: () => closeGrowthPrompt('shortcut', 'ok') }}
        />
      ) : null}
      {growthPrompt === 'notification' ? (
        <GrowthCard
          icon={<Bell size={22} />}
          title="은동전이 모이면 알려 드릴까요?"
          description="매일 저녁 7시에 모인 은동전을 알려 드려요."
          onClose={() => closeGrowthPrompt('notification', 'close')}
          primary={{
            label: '알림 받기',
            loading: busyAction === 'notification',
            onClick: () => runAction('notification', agreeNotification),
          }}
        />
      ) : null}

      <section className="todaySection" aria-label="오늘 할 일">
        <h2 className="sectionHeading">오늘 할 일</h2>
        <List>
          <TaskRow
            icon={<CalendarCheck size={24} />}
            title="오늘 출석하기"
            description={
              checkInAvailable
                ? `${state.streak}일째 출석 · ${formatCoin(checkInAmount)}`
                : `${state.streak}일째 출석했어요 · 다음: ${getNextCheckInBonusLabel(state.streak)}`
            }
            actionLabel={checkInAvailable ? '받기' : '받았어요'}
            disabled={!checkInAvailable || busyAction != null}
            loading={busyAction === 'checkIn'}
            onClick={() => runAction('checkIn', checkIn)}
          />
          <TaskRow
            icon={<Gift size={24} />}
            title="오늘의 황금층"
            ad={adFeaturesVisible}
            description={goldenFloorDescription}
            actionLabel={goldenFloorLabel}
            disabled={busyAction != null || state.openedGoldenFloorToday}
            loading={busyAction === 'golden'}
            onClick={() => runAction('golden', openGoldenFloor)}
          />
          {adFeaturesVisible ? (
            <TaskRow
              icon={<Sparkles size={24} />}
              title="보너스 동전"
              ad
              description={
                state.teachingBonus > 0
                  ? `다음에 받을 때 ${formatCoin(state.teachingBonus)}이 더 쌓여요`
                  : `다음에 받을 때 ${formatCoin(getTeachingBonus())} 더`
              }
              actionLabel={state.teachingBonus > 0 ? '준비됐어요' : '받기'}
              disabled={busyAction != null || state.teachingBonus > 0}
              loading={busyAction === 'teaching'}
              onClick={() => runAction('teaching', receiveTeachingWithAd)}
            />
          ) : null}
          <TaskRow
            icon={<Share2 size={24} />}
            title="내 탑 높이 보여주기"
            description={
              state.coins > 0 ? `지금 ${formatCoin(state.coins)}까지 쌓았어요` : '친구에게 동전쌓기를 보내요'
            }
            actionLabel="공유"
            disabled={busyAction != null}
            loading={busyAction === 'shareLink'}
            onClick={() => runAction('shareLink', shareTowerHeight)}
          />
          {shareVisible ? (
            <TaskRow
              icon={<Megaphone size={24} />}
              title="친구에게 알리기"
              description={state.invitedToday ? '오늘은 알렸어요' : '친구에게 보내면 보너스 동전을 받아요'}
              actionLabel={state.invitedToday ? '알렸어요' : '알리기'}
              disabled={state.invitedToday || busyAction != null}
              loading={busyAction === 'invite'}
              onClick={() => runAction('invite', inviteFriend)}
            />
          ) : null}
        </List>
      </section>

      <TossBannerAd
        adGroupId={FEED_AD_GROUP_ID}
        enabled={hasFeedAdGroupId()}
        variant="card"
        className="feedAdSlot"
        label="피드형 배너 광고"
      />

      <section className="history" aria-label="최근 쌓은 동전">
        <h2 className="sectionHeading">최근 쌓은 동전</h2>
        {state.ledger.length === 0 ? (
          <p className="empty">아직 쌓은 동전이 없어요.</p>
        ) : (
          <ul>
            {state.ledger.slice(0, 5).map((item) => (
              <li key={item.id}>
                <span>{getReasonLabel(item.reason)}</span>
                <b>{formatLedgerAmount(item.reason, item.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <TossBannerAd
        adGroupId={BANNER_AD_GROUP_ID}
        enabled={hasBannerAdGroupId()}
        variant="expanded"
        className="bottomAdSlot"
        label="하단 배너 광고"
      />

      {toast != null ? (
        <div className="toast" role="status" aria-live="polite">
          <strong>{toast.title}</strong>
          <span>{toast.description}</span>
        </div>
      ) : null}

      <FixedBottomCTA
        disabled={headline.ctaDisabled || primaryHandler == null || busyAction != null}
        loading={busyAction === 'primary'}
        onClick={() => {
          if (primaryHandler != null) {
            void runAction('primary', primaryHandler);
          }
        }}
      >
        {headline.cta}
      </FixedBottomCTA>
    </main>
  );
}

function saveGrowthPrompts(state: GrowthPromptState) {
  return setPersistedValue(GROWTH_PROMPT_STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
}

type GrowthCardProps = {
  icon: ReactNode;
  title: string;
  description: string;
  onClose: () => void;
  primary: { label: string; loading?: boolean; onClick: () => void };
};

/** 결과를 본 뒤 한 번 뜨는 작은 안내 카드(홈 화면 바로가기, 알림 동의). 닫으면 다시 안 뜬다. */
function GrowthCard({ icon, title, description, onClose, primary }: GrowthCardProps) {
  return (
    <section className="growthCard" aria-label={title}>
      <span className="growthIcon" aria-hidden="true">
        {icon}
      </span>
      <div className="growthText">
        <strong>{title}</strong>
        <span>{description}</span>
        <div className="growthActions">
          <Button size="small" variant="weak" loading={primary.loading} onClick={primary.onClick}>
            {primary.label}
          </Button>
        </div>
      </div>
      <button type="button" className="growthClose" aria-label="닫기" onClick={onClose}>
        <X size={20} />
      </button>
    </section>
  );
}

const TOWER_LAYERS = 12;
const LAYER_STEP = 17;
const GROUND = 28;

type TowerStageProps = {
  coins: number;
  goal: number;
  mood: BuddyMood;
  bonusOnTop: boolean;
  coinWaiting: boolean;
};

/** 모은 만큼만 동전 층이 올라가고, 동글이가 꼭대기에 서서 같이 올라간다. */
function TowerStage({ coins, goal, mood, bonusOnTop, coinWaiting }: TowerStageProps) {
  const layers = getTowerLayerCount(coins, goal, TOWER_LAYERS);
  const marks = [
    ...getTowerLevels()
      .filter((level) => level.minCoins > 0)
      .map((level) => ({ name: level.name.replace(' 동전탑', ' 탑'), coins: level.minCoins })),
    { name: '목표', coins: goal },
  ];
  const towerTop = GROUND + layers * LAYER_STEP;

  return (
    <section className="towerStage" aria-label={`동전탑 ${coins.toLocaleString()}닢, 목표 ${goal.toLocaleString()}닢`}>
      <div className="towerRuler" aria-hidden="true">
        {marks.map((mark) => {
          const reached = coins >= mark.coins;
          const bottom = GROUND + getTowerLayerCount(mark.coins, goal, TOWER_LAYERS) * LAYER_STEP;
          return (
            <div key={mark.name} className={`rulerMark${reached ? ' rulerMark--reached' : ''}`} style={{ bottom }}>
              <strong>{mark.name === '목표' ? '🏁 목표' : mark.name}</strong> <span>{formatCoin(mark.coins)}</span>
            </div>
          );
        })}
      </div>
      <div className="towerGround" aria-hidden="true" />
      <div className="towerColumn" aria-hidden="true">
        {Array.from({ length: layers }).map((_, index) => (
          <span
            key={index}
            className={`coinLayer${bonusOnTop && index === layers - 1 ? ' coinLayer--gold' : ''}`}
            style={{ bottom: GROUND + index * LAYER_STEP, animationDelay: `${Math.min(index, 8) * 40}ms` }}
          />
        ))}
        <div className={`buddyOnTower buddyOnTower--${mood}`} style={{ bottom: towerTop - 4 }}>
          {coinWaiting ? <span className="waitingCoin" /> : null}
          <CoinBuddy mood={mood} size={84} />
        </div>
      </div>
    </section>
  );
}

type TaskRowProps = {
  icon: ReactNode;
  title: string;
  ad?: boolean;
  description: string;
  actionLabel: string;
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
};

function TaskRow({ icon, title, ad = false, description, actionLabel, disabled, loading, onClick }: TaskRowProps) {
  return (
    <ListRow
      verticalPadding="large"
      left={
        <span className="taskIcon" aria-hidden="true">
          {icon}
        </span>
      }
      contents={
        <ListRow.Texts
          type="2RowTypeA"
          top={
            <span className="taskTitle">
              {title}
              {ad ? (
                <Badge size="xsmall" variant="weak" color="elephant">
                  광고
                </Badge>
              ) : null}
            </span>
          }
          bottom={description}
        />
      }
      right={
        <Button size="medium" variant="weak" disabled={disabled} loading={loading} onClick={onClick}>
          {actionLabel}
        </Button>
      }
    />
  );
}

type TossBannerAdProps = {
  adGroupId: string;
  enabled: boolean;
  variant: 'card' | 'expanded';
  className: string;
  label: string;
};

function TossBannerAd({
  adGroupId,
  enabled,
  variant,
  className,
  label,
}: TossBannerAdProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = containerRef.current;
    if (!enabled || element == null) {
      return;
    }

    let cancelled = false;
    let attached: { destroy: () => void } | null = null;
    setFailed(false);

    attachBannerAd(adGroupId, element, {
      variant,
      onFallback: () => {
        if (!cancelled) {
          setFailed(true);
        }
      },
    }).then((result) => {
      if (cancelled) {
        result?.destroy();
        return;
      }

      attached = result;
      if (result == null) {
        setFailed(true);
      }
    });

    return () => {
      cancelled = true;
      attached?.destroy();
    };
  }, [adGroupId, enabled, variant]);

  // 광고 ID가 없거나 초기화 실패·재고 없음·렌더링 실패(1005 포함)면 영역을 통째로 숨겨 빈 공간을 남기지 않는다.
  // 개발 서버에서만 자리 표시를 보여준다.
  if (!enabled || failed) {
    return import.meta.env.DEV ? (
      <section className={`adSlot ${className}`}>
        <div className="adFallback">
          <span>AD</span>
          <div>
            <strong>[개발] {label} 자리</strong>
            <p>{enabled ? '광고를 불러오지 못해 출시 빌드에서는 이 영역이 숨어요.' : '광고 그룹 ID가 없어 출시 빌드에서는 숨어요.'}</p>
          </div>
        </div>
      </section>
    ) : null;
  }

  return (
    <section className={`adSlot ${className}`}>
      <div ref={containerRef} className="adContainer" aria-label={label} />
    </section>
  );
}

function formatCoin(amount: number) {
  return `${amount.toLocaleString()}닢`;
}

function getReasonLabel(reason: RewardReason) {
  switch (reason) {
    case 'claim':
      return '은동전 받기';
    case 'masters_teaching':
      return '보너스 동전';
    case 'golden_floor':
      return '오늘의 황금층';
    case 'wobble_cleared':
      return '탑 붙잡기';
    case 'friend_invite':
      return '친구에게 알리기';
    case 'tower_exchanged':
      return '동전탑 판매';
    case 'tower_completed':
      return '동전탑 완성';
    case 'check_in':
      return '출석';
    case 'promotion_point':
      return '토스 포인트';
    default:
      return '은동전';
  }
}

function formatLedgerAmount(reason: RewardReason, amount: number) {
  if (reason === 'promotion_point') {
    return `${amount.toLocaleString()}원`;
  }

  return amount > 0 ? `+${formatCoin(amount)}` : '적용';
}

type EventCopy = {
  tone: 'good' | 'trouble' | 'safe';
  title: string;
  description: string;
  actionLabel: string | null;
};

function getEventCopy(
  event: ReturnType<typeof getCurrentApprenticeEvent>,
  steady: boolean,
  state: RewardState,
  now: number,
  adFeaturesVisible: boolean,
): EventCopy | null {
  if (steady) {
    return {
      tone: 'safe',
      title: '탑을 단단히 붙잡았어요',
      description: `${getTowerSteadyRemainingMinutes(state, now)}분 동안 탑이 흔들리지 않아요`,
      actionLabel: null,
    };
  }

  if (event === 'focused') {
    return {
      tone: 'good',
      title: '동글이가 힘이 났어요',
      description: '받을 때마다 3닢 대신 4닢씩 쌓여요',
      actionLabel: null,
    };
  }

  if (event === 'masters_praise') {
    return {
      tone: 'good',
      title: '칭찬 보너스가 붙었어요',
      description: '다음에 받을 때 황금 동전 30닢이 더 쌓여요',
      actionLabel: null,
    };
  }

  if (event === 'nervous') {
    return {
      tone: 'trouble',
      title: '동글이가 긴장했어요',
      description: adFeaturesVisible
        ? '은동전이 조금 늦게 준비돼요. 광고를 보면 바로 풀려요'
        : '은동전이 조금 늦게 준비돼요. 30분 안에 풀려요',
      actionLabel: adFeaturesVisible ? '힘내기' : null,
    };
  }

  if (event === 'wobble') {
    return {
      tone: 'trouble',
      title: '탑이 살짝 흔들려요',
      description: adFeaturesVisible
        ? '다음 한 번은 조금 덜 쌓여요. 광고를 보면 바로 붙잡아요'
        : '다음 한 번은 조금 덜 쌓여요. 30분 안에 풀려요',
      actionLabel: adFeaturesVisible ? '붙잡기' : null,
    };
  }

  return null;
}
