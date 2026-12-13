import type { BuddyMood } from './home-screen';

/**
 * 동글이: 은동전 한 닢이 그대로 캐릭터다. 원·선·점만으로 그려 작은 크기에서도 읽힌다.
 * 색은 은색·남색·토스 파랑 세 가지(+ 흰 하이라이트)만 쓴다.
 * 상태별 표정: idle(평소), ready(받을 동전이 있음), joy(받았음·탑 완성), wobble(흔들림).
 */
const SILVER = '#D1D6DB';
const SILVER_DARK = '#8B95A1';
const NAVY = '#333D4B';
const BLUE = '#3182F6';
const WHITE = '#FFFFFF';

type Props = {
  mood: BuddyMood;
  size?: number;
  className?: string;
};

export function CoinBuddy({ mood, size = 80, className }: Props) {
  const bodyTransform = mood === 'wobble' ? 'rotate(-9 50 90)' : mood === 'joy' ? 'translate(0 -5)' : undefined;
  const armsUp = mood === 'ready' || mood === 'joy';

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <g transform={bodyTransform}>
        {armsUp ? (
          <>
            <path d="M16 58 L6 44" stroke={NAVY} strokeWidth="5" strokeLinecap="round" />
            <path d="M84 58 L94 44" stroke={NAVY} strokeWidth="5" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M15 62 L8 70" stroke={NAVY} strokeWidth="5" strokeLinecap="round" />
            <path d="M85 62 L92 70" stroke={NAVY} strokeWidth="5" strokeLinecap="round" />
          </>
        )}
        <rect x="34" y="84" width="12" height="9" rx="4.5" fill={NAVY} />
        <rect x="54" y="84" width="12" height="9" rx="4.5" fill={NAVY} />
        <circle cx="50" cy="54" r="35" fill={SILVER} stroke={NAVY} strokeWidth="4" />
        <circle cx="50" cy="54" r="27" fill="none" stroke={SILVER_DARK} strokeWidth="2.5" strokeDasharray="3 4" />
        <path d="M30 34 Q36 26 46 24" stroke={WHITE} strokeWidth="4" fill="none" strokeLinecap="round" />
        <Eyes mood={mood} />
        <Mouth mood={mood} />
      </g>
      <Extras mood={mood} />
    </svg>
  );
}

function Eyes({ mood }: { mood: BuddyMood }) {
  const y = 51;
  switch (mood) {
    case 'joy':
      return (
        <>
          <path d="M35 52 Q40 46 45 52" stroke={NAVY} strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <path d="M55 52 Q60 46 65 52" stroke={NAVY} strokeWidth="3.2" fill="none" strokeLinecap="round" />
        </>
      );
    case 'ready':
      return (
        <>
          <circle cx="40" cy={y} r="5.8" fill={NAVY} />
          <circle cx="41.6" cy={y - 1.8} r="1.7" fill={WHITE} />
          <circle cx="60" cy={y} r="5.8" fill={NAVY} />
          <circle cx="61.6" cy={y - 1.8} r="1.7" fill={WHITE} />
        </>
      );
    case 'wobble':
      return (
        <>
          <circle cx="38.5" cy={y + 1} r="3.5" fill={NAVY} />
          <circle cx="58.5" cy={y + 1} r="3.5" fill={NAVY} />
          <path d="M34 46 L44 42" stroke={NAVY} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M66 46 L56 42" stroke={NAVY} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    default:
      return (
        <>
          <circle cx="40" cy={y} r="4.5" fill={NAVY} />
          <circle cx="60" cy={y} r="4.5" fill={NAVY} />
        </>
      );
  }
}

function Mouth({ mood }: { mood: BuddyMood }) {
  switch (mood) {
    case 'joy':
      return <path d="M42 60 Q50 73 58 60 Z" fill={NAVY} />;
    case 'ready':
      return <ellipse cx="50" cy="64" rx="4" ry="4.5" fill={NAVY} />;
    case 'wobble':
      return (
        <path d="M42 64 q2.7 -3 5.3 0 t5.3 0 t5.3 0" stroke={NAVY} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      );
    default:
      return <path d="M44 62 Q50 68 56 62" stroke={NAVY} strokeWidth="3" fill="none" strokeLinecap="round" />;
  }
}

function Extras({ mood }: { mood: BuddyMood }) {
  switch (mood) {
    case 'ready':
      return (
        <g fill={BLUE}>
          <rect x="82" y="6" width="6" height="16" rx="3" />
          <circle cx="85" cy="28" r="3.2" />
        </g>
      );
    case 'joy':
      return (
        <g fill={BLUE}>
          <path d="M12 14 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5z" />
          <path d="M86 8 l2 4.5 4.5 2 -4.5 2 -2 4.5 -2 -4.5 -4.5 -2 4.5 -2z" />
        </g>
      );
    case 'wobble':
      return (
        <>
          <path d="M86 18 q-5 8 0 11 q5 -3 0 -11z" fill={BLUE} />
          <path d="M6 60 q-3 6 0 12 M12 56 q-3 6 0 12" stroke={SILVER_DARK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </>
      );
    default:
      return null;
  }
}
