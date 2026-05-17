import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BadgeCheck,
  CalendarCheck,
  Coins,
  Gift,
  Hammer,
  History,
  Medal,
  Share2,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
} from 'lucide-react';
import { Button } from '@toss/tds-mobile';
import { getUserHash, showRewardedAd, startFriendInvite } from './ait';
import { CONTACTS_VIRAL_MODULE_ID, hasRewardedAdGroupId, REWARDED_AD_GROUP_ID } from './config';
import {
  claimAccumulatedCoins,
  completeTower,
  getCoinDropIntervalMs,
  getCurrentApprenticeEvent,
  getCurrentLevel,
  getGoldenFloorCoins,
  getNextCoinRemainingMs,
  getPendingCoins,
  getTeachingBonus,
  getTodayKey,
  getTowerProgress,
  getTowerSteadyRemainingMinutes,
  grantReward,
  isTowerSteady,
  loadRewardState,
  receiveMastersTeaching,
  RewardReason,
  RewardState,
  steadyTowerWithAd,
} from './rewards';

type Toast = {
  title: string;
  description: string;
};

export default function App() {
  const [state, setState] = useState<RewardState | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    getUserHash().then(async (userHash) => {
      setState(await loadRewardState(userHash));
    });
  }, []);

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

    now;
    return getPendingCoins(state);
  }, [state, now]);

  const nextCoinRemainingMs = useMemo(() => {
    if (state == null) {
      return 0;
    }

    now;
    return getNextCoinRemainingMs(state);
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
  const apprenticeEvent = getCurrentApprenticeEvent(state);
  const towerSteady = isTowerSteady(state);
  const apprenticeEventCopy = getApprenticeEventCopy(apprenticeEvent, towerSteady, state);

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
    const ad = await playRewardedAd();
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

    const ad = await playRewardedAd();
    if (!ad) {
      return;
    }

    const coins = getGoldenFloorCoins();
    const result = await grantReward(state, {
      reason: 'golden_floor',
      rewardKey: `${getTodayKey()}:golden_floor`,
      amount: coins,
    });

    setState(result.state);
    setToast({
      title: `황금층에서 ${formatCoin(coins)}`,
      description: '제자가 오늘의 황금 동전을 찾았어요.',
    });
  };

  const steadyTower = async () => {
    const ad = await playRewardedAd();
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
    const reward = await startFriendInvite(CONTACTS_VIRAL_MODULE_ID);
    const coins = Math.max(Number(reward.amount) || 300, 300);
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

  const finishTower = async () => {
    const result = await completeTower(state);
    setState(result.state);
    setToast(
      result.completed
        ? { title: '동전탑 하나를 완성했어요', description: '다음 탑은 조금 더 높게 준비됐어요.' }
        : { title: '아직 탑이 덜 쌓였어요', description: '은동전을 더 모으면 동전탑을 완성할 수 있어요.' },
    );
  };

  const playRewardedAd = async () => {
    if (!hasRewardedAdGroupId()) {
      setToast({
        title: '광고 그룹 ID가 필요해요',
        description: '.env에 VITE_REWARDED_AD_GROUP_ID를 설정하면 실제 광고가 연결돼요.',
      });
      return false;
    }

    const ad = await showRewardedAd(REWARDED_AD_GROUP_ID);
    if (!ad.earned) {
      setToast({
        title: '광고 시청이 완료되지 않았어요',
        description: '보상 조건을 충족하면 은동전을 받을 수 있어요.',
      });
      return false;
    }

    return true;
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
            <div className="fallingSilverCoin" style={{ animationDuration: `${getCoinDropIntervalMs(state)}ms` }} />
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

      <section className="boostGrid" aria-label="광고 보너스">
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
        <BoostCard
          icon={<Gift size={26} />}
          title="황금층 열기"
          description={state.openedGoldenFloorToday ? '내일 다시 열 수 있어요' : '광고 보고 오늘의 황금 동전 찾기'}
          badge="AD"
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
        <MissionRow
          icon={<Share2 size={22} />}
          title="친구에게 공유하기"
          description={state.invitedToday ? '오늘 공유 보상 완료' : '공유 완료 시 보너스 은동전을 받아요'}
          actionLabel={state.invitedToday ? '완료' : '공유'}
          disabled={state.invitedToday || busyAction != null}
          loading={busyAction === 'invite'}
          onClick={() => runAction('invite', inviteFriend)}
        />
        <MissionRow
          icon={<CalendarCheck size={22} />}
          title="일주일 방문 미션"
          description={`${state.streak}일 연속 방문 중이에요`}
          actionLabel={`${state.streak}일`}
          disabled
          loading={false}
          onClick={() => undefined}
        />
      </section>

      <section className="completeCard">
        <div>
          <Trophy size={23} />
          <div>
            <h2>동전탑 완성</h2>
            <p>탑을 목표까지 쌓으면 다음 단계가 열려요.</p>
          </div>
        </div>
        <Button size="medium" disabled={busyAction != null || state.coins < state.towerGoal} onClick={() => runAction('complete', finishTower)}>
          완성
        </Button>
      </section>

      <section className="nativeAdMock">
        <span>AD</span>
        <div>
          <strong>추천 광고 영역</strong>
          <p>미션 사이에 피드형 광고를 배치하기 좋은 위치예요.</p>
        </div>
      </section>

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
                <b>{item.amount > 0 ? `+${formatCoin(item.amount)}` : '적용'}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="bannerAdMock">
        <span>AD</span>
        <p>하단 배너 광고 영역</p>
      </div>

      {toast != null ? (
        <div className="toast" role="status">
          <strong>{toast.title}</strong>
          <span>{toast.description}</span>
        </div>
      ) : null}
    </main>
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
  badge: string;
  tone?: 'gold' | 'silver';
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
};

function BoostCard({ icon, title, description, badge, tone = 'silver', disabled, loading, onClick }: BoostCardProps) {
  return (
    <button className={`boostCard boostCard--${tone}`} disabled={disabled || loading} onClick={onClick}>
      <span className="adBadge">{badge}</span>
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
    case 'tower_completed':
      return '동전탑 완성';
    default:
      return '은동전 적립';
  }
}

function getWaitingCopy(event: ReturnType<typeof getCurrentApprenticeEvent>, nextCoinRemainingMs: number) {
  switch (event) {
    case 'focused':
      return `제자가 집중해서 준비 중 · ${formatDuration(nextCoinRemainingMs)}`;
    case 'masters_praise':
      return `장인의 칭찬을 떠올리는 중 · ${formatDuration(nextCoinRemainingMs)}`;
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
) {
  if (steady) {
    return {
      icon: <Timer size={22} />,
      title: '장인이 탑을 살펴보는 중',
      description: `${getTowerSteadyRemainingMinutes(state)}분 동안 방해 이벤트가 나타나지 않아요`,
      actionLabel: '안전',
      canAct: false,
    };
  }

  if (event === 'focused') {
    return {
      icon: <Medal size={22} />,
      title: '제자가 집중했어요',
      description: '다음 수령 은동전이 1닢씩 더 준비돼요',
      actionLabel: '좋아요',
      canAct: false,
    };
  }

  if (event === 'masters_praise') {
    return {
      icon: <Sparkles size={22} />,
      title: '장인의 칭찬',
      description: '다음 수령에 작은 황금 동전 보너스가 붙어요',
      actionLabel: '좋아요',
      canAct: false,
    };
  }

  if (event === 'nervous') {
    return {
      icon: <Timer size={22} />,
      title: '제자가 긴장했어요',
      description: '조심히 쌓느라 은동전 준비 시간이 더 걸려요',
      actionLabel: '장인의 격려',
      canAct: true,
    };
  }

  if (event === 'wobble') {
    return {
      icon: <ShieldCheck size={22} />,
      title: '탑이 살짝 흔들려요',
      description: '다음 한 번 받을 은동전이 조금 줄어요',
      actionLabel: '장인 호출',
      canAct: true,
    };
  }

  return null;
}
