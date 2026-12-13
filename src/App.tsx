import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BadgeCheck,
  CalendarCheck,
  Coins,
  Gift,
  Hammer,
  History,
  Medal,
  RotateCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Timer,
} from 'lucide-react';
import { Button } from '@toss/tds-mobile';
import {
  attachBannerAd,
  getRewardedAdController,
  getUserHash,
  grantPromotionPoint,
  showRewardedAd,
  startFriendInvite,
  trackConversionEvent,
} from './ait';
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
  PROMOTION_CODE,
  PROMOTION_REWARD_AMOUNT,
  REWARDED_AD_GROUP_ID,
} from './config';
import {
  getProgressReachedEventKey,
  getProgressReachedStorageKey,
  PROGRESS_REACHED_EVENT,
} from './conversion-events';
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
  getCoinDropIntervalMs,
  getCurrentApprenticeEvent,
  getCurrentLevel,
  getGoldenFloorCoins,
  getNextCoinRemainingMs,
  getPendingCoins,
  getTeachingBonus,
  getTowerBreakRemainingCount,
  getTodayKey,
  getTowerProgress,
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

export default function App() {
  const [state, setState] = useState<RewardState | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [now, setNow] = useState(Date.now());
  const [goldenFloorPreviewCoins, setGoldenFloorPreviewCoins] = useState<number | null>(null);
  const [promotionSuspension, setPromotionSuspension] = useState<PromotionSuspension | null>(null);
  const [adStatus, setAdStatus] = useState<RewardedAdStatus | 'unsupported' | null>(null);
  const trackedProgressReachedRef = useRef<string | null>(null);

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

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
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
        <div className="loadingMark">
          <Coins size={28} />
        </div>
      </main>
    );
  }

  const progress = getTowerProgress(state);
  const level = getCurrentLevel(state.coins);
  const apprenticeEvent = getCurrentApprenticeEvent(state, now);
  const towerSteady = isTowerSteady(state, now);
  const adFeaturesVisible = areAdFeaturesVisible(rewardedAdMode, adStatus, isDev);
  const apprenticeEventCopy = getApprenticeEventCopy(apprenticeEvent, towerSteady, state, now, adFeaturesVisible);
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
  const shareVisible = hasContactsViralModuleId() || isDev;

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
        description: '잠시 뒤 다시 시도해 주세요.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const claimCoins = async () => {
    const result = await claimAccumulatedCoins(state);
    setState(result.state);
    setToast(
      result.claimed > 0
        ? { title: `은동전 ${formatCoin(result.claimed)}을 받았어요`, description: '제자가 다시 은동전을 준비해요.' }
        : { title: '아직 받을 은동전이 없어요', description: '조금 더 기다리거나 장인의 가르침을 받아보세요.' },
    );
  };

  const receiveTeachingWithAd = async () => {
    const ad = await playRewardedAd('masters_teaching', false);
    if (!ad) {
      return;
    }

    const next = await receiveMastersTeaching(state);
    setState(next);
    setToast({
      title: '장인의 가르침을 받았어요',
      description: `다음에 받을 때 황금 동전 ${formatCoin(getTeachingBonus())}이 함께 쌓여요.`,
    });
  };

  const openGoldenFloor = async () => {
    if (state.openedGoldenFloorToday) {
      setToast({
        title: '오늘 황금층은 이미 열었어요',
        description: '내일 다시 도전할 수 있어요.',
      });
      return;
    }

    if (goldenFloorPreviewCoins == null) {
      const previewCoins = getGoldenFloorCoins();
      setGoldenFloorPreviewCoins(previewCoins);
      setToast({
        title: `황금층에서 ${formatCoin(previewCoins)} 발견`,
        description: adFeaturesVisible ? '광고를 보면 오늘의 황금 동전을 받을 수 있어요.' : '한 번 더 누르면 오늘의 황금 동전을 받아요.',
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
    setToast({
      title: `황금층에서 ${formatCoin(goldenFloorPreviewCoins)}`,
      description: '제자가 오늘의 황금 동전을 찾았어요.',
    });
  };

  const steadyTower = async () => {
    const ad = await playRewardedAd('steady_tower', false);
    if (!ad) {
      return;
    }

    const next = await steadyTowerWithAd(state);
    setState(next);
    setToast({
      title: '장인이 탑을 살펴봤어요',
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
        title: '공유 완료가 확인되지 않았어요',
        description: '공유 완료 이벤트가 확인되면 보상을 받을 수 있어요.',
      });
      return;
    }

    const result = await grantReward(state, {
      reason: 'friend_invite',
      rewardKey: `${getTodayKey()}:friend_invite`,
      amount: coins,
    });

    setState(result.state);
    setToast({
      title: result.granted ? `공유 보너스 ${formatCoin(coins)}` : '오늘 공유 보상은 이미 받았어요',
      description: reward.isMock ? '브라우저에서는 테스트 보상으로 처리했어요.' : '공유 완료 이벤트가 확인됐어요.',
    });
  };

  const checkIn = async () => {
    const result = await claimDailyCheckIn(state, todayKey);
    setState(result.state);
    setToast(
      !result.checkedIn
        ? { title: '오늘은 이미 출석했어요', description: '내일 다시 와 주세요.' }
        : result.claimed > 0
          ? { title: `출석 보상 ${formatCoin(result.claimed)}`, description: `${state.streak}일 연속 출석했어요.` }
          : { title: '출석했어요', description: '탑이 가득 차서 보상은 탑을 판 뒤에 쌓을 수 있어요.' },
    );
  };

  const exchangeTower = async () => {
    if (state.coins < state.towerGoal) {
      setToast({ title: '아직 탑이 덜 쌓였어요', description: '은동전을 더 모으면 동전탑을 팔 수 있어요.' });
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
      setToast({ title: '아직 탑이 덜 쌓였어요', description: '은동전을 더 모으면 동전탑을 팔 수 있어요.' });
      return;
    }

    await trackConversionEvent('reward_claim_completed', {
      ...conversionParams,
      completedCount: state.completedTowers + 1,
      broke: result.broke,
      testPayout,
    });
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
        : { title: '지금은 광고를 볼 수 없어요', description: '잠시 뒤에 다시 해주세요.' },
    );
    return false;
  };

  return (
    <main className="app coinTowerApp">
      <section className="towerHero">
        <div className="heroTop">
          <div>
            <p className="eyebrow">동전 장인 제자가 수련 중</p>
            <h1>동전 장인 제자가 탑을 더 높이고 있어요</h1>
          </div>
          <div className="heroIcon" aria-hidden="true">
            <Hammer size={30} />
          </div>
        </div>

        <div className="towerStage" aria-label="동전탑 진행도">
          <div className="speech">
            <Coins size={18} />
            <span>
              {pendingCoins > 0 ? `제자가 은동전 ${formatCoin(pendingCoins)}을 준비했어요` : getWaitingCopy(apprenticeEvent, nextCoinRemainingMs)}
            </span>
          </div>
          <div className="towerVisual">
            <div className="fallingSilverCoin" style={{ animationDuration: `${getCoinDropIntervalMs(state, now)}ms` }} />
            <div className="coinTower" aria-hidden="true">
              {Array.from({ length: 7 }).map((_, index) => (
                <span
                  key={index}
                  className={(state.teachingBonus > 0 || apprenticeEvent === 'masters_praise') && index === 5 ? 'goldCoinLayer' : undefined}
                />
              ))}
            </div>
            <div className="apprentice" aria-hidden="true">
              <span className="apprenticeHead" />
              <span className="apprenticeBody" />
              <span className="apprenticeTool" />
            </div>
          </div>
        </div>

        <div className="towerStats">
          <div>
            <span>쌓은 은동전</span>
            <strong>{formatCoin(state.coins)}</strong>
          </div>
          <div>
            <span>다음 탑 목표</span>
            <strong>{formatCoin(state.towerGoal)}</strong>
          </div>
        </div>

        <div className="progressBlock">
          <div className="progressLabel">
            <span>{level.name}</span>
            <b>{Math.floor(progress)}%</b>
          </div>
          <div className="progressTrack">
            <div className="progressFill" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <Button size="large" disabled={busyAction != null || pendingCoins <= 0} onClick={() => runAction('claim', claimCoins)}>
          {pendingCoins > 0
            ? `제자에게 은동전 ${formatCoin(pendingCoins)} 받기`
            : apprenticeEvent === 'nervous'
              ? `제자 격려 기다리는 중 ${formatDuration(nextCoinRemainingMs)}`
              : apprenticeEvent === 'wobble'
                ? `조심히 쌓는 중 ${formatDuration(nextCoinRemainingMs)}`
              : `은동전 기다리는 중 ${formatDuration(nextCoinRemainingMs)}`}
        </Button>
      </section>

      <section className={`boostGrid${adFeaturesVisible ? '' : ' boostGrid--single'}`} aria-label="보너스">
        {adFeaturesVisible ? (
          <BoostCard
            icon={<Sparkles size={26} />}
            title="장인의 가르침"
            description={state.teachingBonus > 0 ? `다음 쌓기에 ${formatCoin(state.teachingBonus)} 추가` : '광고 보고 다음 쌓기에 황금 동전 추가'}
            badge="AD"
            tone="gold"
            disabled={busyAction != null || state.teachingBonus > 0}
            loading={busyAction === 'teaching'}
            onClick={() => runAction('teaching', receiveTeachingWithAd)}
          />
        ) : null}
        <BoostCard
          icon={<Gift size={26} />}
          title="황금층 열기"
          description={
            state.openedGoldenFloorToday
              ? '내일 다시 열 수 있어요'
              : goldenFloorPreviewCoins != null
                ? `${formatCoin(goldenFloorPreviewCoins)} 발견 · ${adFeaturesVisible ? '광고 보고 받기' : '눌러서 받기'}`
                : '먼저 황금층을 살펴보고 보너스 확인'
          }
          badge={adFeaturesVisible ? 'AD' : null}
          tone="gold"
          disabled={busyAction != null || state.openedGoldenFloorToday}
          loading={busyAction === 'golden'}
          onClick={() => runAction('golden', openGoldenFloor)}
        />
      </section>

      <section className="missionList">
        {apprenticeEventCopy != null ? (
          <MissionRow
            icon={apprenticeEventCopy.icon}
            title={apprenticeEventCopy.title}
            description={apprenticeEventCopy.description}
            actionLabel={apprenticeEventCopy.actionLabel}
            disabled={!apprenticeEventCopy.canAct || busyAction != null}
            loading={busyAction === 'steady'}
            onClick={() => runAction('steady', steadyTower)}
          />
        ) : null}
        {shareVisible ? (
          <MissionRow
            icon={<Share2 size={22} />}
            title="친구에게 공유하기"
            description={state.invitedToday ? '오늘 공유 보상 완료' : '공유 완료 시 보너스 은동전을 받아요'}
            actionLabel={state.invitedToday ? '완료' : '공유'}
            disabled={state.invitedToday || busyAction != null}
            loading={busyAction === 'invite'}
            onClick={() => runAction('invite', inviteFriend)}
          />
        ) : null}
        <MissionRow
          icon={<CalendarCheck size={22} />}
          title="오늘 출석 보상"
          description={
            checkInAvailable
              ? `${state.streak}일 연속 · 지금 ${formatCoin(getDailyCheckInRewardAmount(state.streak))} 받기`
              : `${state.streak}일 연속 출석 완료 · ${getNextCheckInBonusLabel(state.streak)}`
          }
          actionLabel={checkInAvailable ? '받기' : '완료'}
          disabled={!checkInAvailable || busyAction != null}
          loading={busyAction === 'checkIn'}
          onClick={() => runAction('checkIn', checkIn)}
        />
      </section>

      <section className="completeCard">
        <div>
          <RotateCw size={23} />
          <div>
            <h2>{saleCopy.title}</h2>
            <p>{saleCopy.description}</p>
            {state.completedTowers > 0 ? <p className="medalCount">받은 장인 훈장 {state.completedTowers}개</p> : null}
          </div>
        </div>
        <Button
          size="medium"
          disabled={busyAction != null || !saleCopy.canSell || state.coins < state.towerGoal}
          onClick={() => runAction('exchange', exchangeTower)}
        >
          {saleCopy.buttonLabel}
        </Button>
      </section>

      <TossBannerAd
        adGroupId={FEED_AD_GROUP_ID}
        enabled={hasFeedAdGroupId()}
        variant="card"
        className="feedAdSlot"
        label="피드형 배너 광고"
      />

      <section className="history">
        <div className="sectionTitle">
          <History size={19} />
          <h2>최근 적립</h2>
        </div>
        {state.ledger.length === 0 ? (
          <p className="empty">아직 적립 내역이 없어요.</p>
        ) : (
          <ul>
            {state.ledger.slice(0, 5).map((item) => (
              <li key={item.id}>
                <BadgeCheck size={18} />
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
    </main>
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

function formatDuration(ms: number) {
  const totalSeconds = Math.max(Math.ceil(ms / 1000), 0);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

type BoostCardProps = {
  icon: ReactNode;
  title: string;
  description: string;
  badge: string | null;
  tone?: 'gold' | 'silver';
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
};

function BoostCard({ icon, title, description, badge, tone = 'silver', disabled, loading, onClick }: BoostCardProps) {
  return (
    <button className={`boostCard boostCard--${tone}`} disabled={disabled || loading} onClick={onClick}>
      {badge != null ? <span className="adBadge">{badge}</span> : null}
      <span className="boostIcon">{icon}</span>
      <strong>{title}</strong>
      <small>{loading ? '처리 중' : description}</small>
    </button>
  );
}

type MissionRowProps = {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel: string;
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
};

function MissionRow({ icon, title, description, actionLabel, disabled, loading, onClick }: MissionRowProps) {
  return (
    <article className="missionRow">
      <div className="missionIcon" aria-hidden="true">
        {icon}
      </div>
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <Button size="small" disabled={disabled || loading} onClick={onClick}>
        {loading ? '처리 중' : actionLabel}
      </Button>
    </article>
  );
}

function getReasonLabel(reason: RewardReason) {
  switch (reason) {
    case 'claim':
      return '은동전 수령';
    case 'masters_teaching':
      return '장인의 가르침';
    case 'golden_floor':
      return '황금층 보너스';
    case 'wobble_cleared':
      return '탑 흔들림 해결';
    case 'friend_invite':
      return '친구 공유 보상';
    case 'tower_exchanged':
      return '동전탑 판매';
    case 'tower_completed':
      return '동전탑 완성';
    case 'check_in':
      return '출석 보상';
    case 'promotion_point':
      return '토스 포인트';
    default:
      return '은동전 적립';
  }
}

function formatLedgerAmount(reason: RewardReason, amount: number) {
  if (reason === 'promotion_point') {
    return `${amount.toLocaleString()}원`;
  }

  return amount > 0 ? `+${formatCoin(amount)}` : '적용';
}

function getWaitingCopy(event: ReturnType<typeof getCurrentApprenticeEvent>, nextCoinRemainingMs: number) {
  switch (event) {
    case 'focused':
      return `제자가 집중해서 4닢씩 준비 중 · ${formatDuration(nextCoinRemainingMs)}`;
    case 'masters_praise':
      return `장인의 칭찬 +30닢 준비 중 · ${formatDuration(nextCoinRemainingMs)}`;
    case 'nervous':
      return `제자가 긴장해서 천천히 쌓는 중 · ${formatDuration(nextCoinRemainingMs)}`;
    case 'wobble':
      return `탑이 살짝 흔들려 조심히 쌓는 중 · ${formatDuration(nextCoinRemainingMs)}`;
    default:
      return `다음 은동전까지 ${formatDuration(nextCoinRemainingMs)}`;
  }
}

function getApprenticeEventCopy(
  event: ReturnType<typeof getCurrentApprenticeEvent>,
  steady: boolean,
  state: RewardState,
  now: number,
  adFeaturesVisible: boolean,
) {
  if (steady) {
    return {
      icon: <Timer size={22} />,
      title: '장인이 탑을 살펴보는 중',
      description: `${getTowerSteadyRemainingMinutes(state, now)}분 동안 방해 이벤트가 나타나지 않아요`,
      actionLabel: '안전',
      canAct: false,
    };
  }

  if (event === 'focused') {
    return {
      icon: <Medal size={22} />,
      title: '제자가 집중했어요',
      description: '은동전 받을 때마다 3닢 대신 4닢씩 받아요',
      actionLabel: '좋아요',
      canAct: false,
    };
  }

  if (event === 'masters_praise') {
    return {
      icon: <Sparkles size={22} />,
      title: '장인의 칭찬',
      description: '은동전 받을 때 황금 동전 30닢이 함께 붙어요',
      actionLabel: '좋아요',
      canAct: false,
    };
  }

  if (event === 'nervous') {
    return {
      icon: <Timer size={22} />,
      title: '제자가 긴장했어요',
      description: adFeaturesVisible ? '조심히 쌓느라 은동전 준비 시간이 더 걸려요' : '조심히 쌓느라 은동전 준비 시간이 더 걸려요. 30분 안에 풀려요',
      actionLabel: adFeaturesVisible ? '장인의 격려' : '기다리기',
      canAct: adFeaturesVisible,
    };
  }

  if (event === 'wobble') {
    return {
      icon: <ShieldCheck size={22} />,
      title: '탑이 살짝 흔들려요',
      description: adFeaturesVisible ? '다음 한 번 받을 은동전이 조금 줄어요' : '다음 한 번 받을 은동전이 조금 줄어요. 30분 안에 풀려요',
      actionLabel: adFeaturesVisible ? '장인 호출' : '기다리기',
      canAct: adFeaturesVisible,
    };
  }

  return null;
}
