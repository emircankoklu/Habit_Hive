import { useEffect, useId, useState } from 'react';

export type LogoPulseTarget =
  | 'workout'
  | 'steps'
  | 'water'
  | 'food'
  | 'screen'
  | 'score'
  | 'hive';

export interface LogoPulseEvent {
  target: LogoPulseTarget;
  nonce: number;
}

interface HabitHiveLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  animateIntro?: boolean;
  pulseEvent?: LogoPulseEvent | null;
  alt?: string;
}

interface HexCellSpec {
  id: string;
  cx: number;
  cy: number;
  r: number;
  delayMs: number;
  targets: LogoPulseTarget[];
}

function flatHexPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 3) * i;
    const x = (cx + r * Math.cos(angle)).toFixed(1);
    const y = (cy + r * Math.sin(angle)).toFixed(1);
    pts.push(`${x},${y}`);
  }
  return pts.join(' ');
}

// Coordinates aligned to 1024x1024 /icons/habit-hive-logo.png
const SIDE_HEX_CELLS: HexCellSpec[] = [
  // Phase 1 (0.60s+): spor / squat / halter
  { id: 'sport-run', cx: 147, cy: 392, r: 35, delayMs: 600, targets: ['steps', 'workout'] },
  { id: 'sport-squat', cx: 108, cy: 452, r: 35, delayMs: 640, targets: ['workout'] },
  { id: 'sport-dumbbell', cx: 147, cy: 504, r: 34, delayMs: 680, targets: ['workout'] },
  // Phase 2 (0.72s–1.05s): telefon / bardak / yemek / elma / kitap
  { id: 'screen-phone', cx: 111, cy: 560, r: 33, delayMs: 730, targets: ['screen'] },
  { id: 'water-glass', cx: 174, cy: 559, r: 33, delayMs: 775, targets: ['water'] },
  { id: 'phone-call', cx: 906, cy: 454, r: 34, delayMs: 790, targets: ['screen', 'hive'] },
  { id: 'food-bowl', cx: 873, cy: 396, r: 35, delayMs: 835, targets: ['food'] },
  { id: 'food-apple', cx: 873, cy: 504, r: 34, delayMs: 875, targets: ['food'] },
  { id: 'study-book', cx: 906, cy: 558, r: 34, delayMs: 915, targets: ['hive'] },
];

const POLLEN_SPECKS: Array<{ cx: number; cy: number; r: number; delayMs: number }> = [
  { cx: 456, cy: 432, r: 4.5, delayMs: 260 },
  { cx: 492, cy: 416, r: 3.8, delayMs: 290 },
  { cx: 528, cy: 436, r: 4.6, delayMs: 320 },
  { cx: 564, cy: 454, r: 4.2, delayMs: 275 },
  { cx: 468, cy: 484, r: 5.0, delayMs: 345 },
  { cx: 514, cy: 504, r: 4.4, delayMs: 375 },
  { cx: 556, cy: 518, r: 4.0, delayMs: 315 },
  { cx: 436, cy: 536, r: 4.2, delayMs: 395 },
  { cx: 496, cy: 556, r: 4.8, delayMs: 360 },
  { cx: 348, cy: 400, r: 3.5, delayMs: 285 },
  { cx: 286, cy: 402, r: 3.2, delayMs: 335 },
  { cx: 230, cy: 410, r: 3.0, delayMs: 390 },
  { cx: 676, cy: 404, r: 3.4, delayMs: 300 },
  { cx: 742, cy: 414, r: 3.6, delayMs: 350 },
  { cx: 814, cy: 434, r: 3.2, delayMs: 405 },
  { cx: 194, cy: 650, r: 4.2, delayMs: 380 },
  { cx: 826, cy: 674, r: 4.5, delayMs: 415 },
];

const STAR_POINTS: Array<{ cx: number; cy: number; delayMs: number }> = [
  { cx: 226, cy: 782, delayMs: 1160 },
  { cx: 418, cy: 870, delayMs: 1190 },
  { cx: 602, cy: 870, delayMs: 1210 },
  { cx: 772, cy: 782, delayMs: 1230 },
];

export function HabitHiveLogo({
  size = 'md',
  className = '',
  animateIntro = true,
  pulseEvent = null,
  alt = 'HabitHive logosu',
}: HabitHiveLogoProps) {
  const uid = useId().replace(/:/g, '');
  const [activePulse, setActivePulse] = useState<LogoPulseEvent | null>(null);

  useEffect(() => {
    if (!pulseEvent) {
      return;
    }
    setActivePulse(pulseEvent);
    const timer = window.setTimeout(() => {
      setActivePulse((current) =>
        current?.nonce === pulseEvent.nonce ? null : current,
      );
    }, 680);
    return () => window.clearTimeout(timer);
  }, [pulseEvent]);

  const reactiveTarget = activePulse?.target ?? null;

  return (
    <span
      className={`hh-logo hh-logo--${size}${animateIntro ? ' is-intro' : ''}${className ? ` ${className}` : ''}`}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
    >
      <span className="hh-logo__patch">
        <img
          className="hh-logo__img"
          src="/icons/habit-hive-logo.png"
          alt=""
          draggable={false}
        />

        <svg
          className="hh-logo__overlay"
          viewBox="0 0 1024 1024"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}-sweep`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff8d6" stopOpacity="0" />
              <stop offset="35%" stopColor="#ffe58f" stopOpacity="0.88" />
              <stop offset="55%" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="75%" stopColor="#f2c44d" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#d9a126" stopOpacity="0" />
            </linearGradient>

            <radialGradient id={`${uid}-meal-glow`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffe58f" stopOpacity="0.8" />
              <stop offset="65%" stopColor="#f2c44d" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#f2c44d" stopOpacity="0" />
            </radialGradient>

            <radialGradient id={`${uid}-water-glow`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#9be2ff" stopOpacity="0.85" />
              <stop offset="65%" stopColor="#4bb8f0" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#4bb8f0" stopOpacity="0" />
            </radialGradient>

            <radialGradient id={`${uid}-energy-glow`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffd166" stopOpacity="0.9" />
              <stop offset="65%" stopColor="#ff7b29" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#ff7b29" stopOpacity="0" />
            </radialGradient>

            <clipPath id={`${uid}-ant-left`}>
              <path d="M188,374 L438,374 L438,426 L188,426 Z" />
            </clipPath>
            <clipPath id={`${uid}-ant-right`}>
              <path d="M582,376 L872,376 L872,464 L582,464 Z" />
            </clipPath>
            <filter id={`${uid}-soft`}>
              <feGaussianBlur stdDeviation="4" />
            </filter>

            <linearGradient id={`${uid}-cover-left`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1b1817" />
              <stop offset="28%" stopColor="#261f18" />
              <stop offset="52%" stopColor="#eab959" />
              <stop offset="100%" stopColor="#c9953c" />
            </linearGradient>

            <linearGradient id={`${uid}-cover-right`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#b9782a" />
              <stop offset="48%" stopColor="#e39d36" />
              <stop offset="68%" stopColor="#191412" />
              <stop offset="100%" stopColor="#161311" />
            </linearGradient>
          </defs>

          {/* 0.0 - 0.25s: Clockwise specular sweep on the outer gold embroidery ring */}
          {animateIntro && (
            <circle
              className="hh-outer-sweep"
              cx="512"
              cy="512"
              r="450"
              fill="none"
              stroke={`url(#${uid}-sweep)`}
              strokeWidth="26"
              strokeLinecap="round"
              strokeDasharray="640 2188"
            />
          )}

          {/* 0.25 - 0.60s: Bee awakening — counter-phase antennae micro-oscillation & pollen glints */}
          {animateIntro && size !== 'sm' && (
            <g className="hh-antennae-phase">
              {/* Soft local cover only active during 0.25-0.60s so rotated antennae stay crisp */}
              <path
                className="hh-antenna-cover"
                d="M196,412 Q314,380 426,408"
                fill="none"
                stroke={`url(#${uid}-cover-left)`}
                strokeWidth="15"
                strokeLinecap="round"
                filter={`url(#${uid}-soft)`}
              />
              <path
                className="hh-antenna-cover"
                d="M594,412 Q726,386 858,452"
                fill="none"
                stroke={`url(#${uid}-cover-right)`}
                strokeWidth="15"
                strokeLinecap="round"
                filter={`url(#${uid}-soft)`}
              />
              <g className="hh-antenna hh-antenna--left" clipPath={`url(#${uid}-ant-left)`}>
                <image
                  href="/icons/habit-hive-logo.png"
                  x="0"
                  y="0"
                  width="1024"
                  height="1024"
                />
              </g>
              <g className="hh-antenna hh-antenna--right" clipPath={`url(#${uid}-ant-right)`}>
                <image
                  href="/icons/habit-hive-logo.png"
                  x="0"
                  y="0"
                  width="1024"
                  height="1024"
                />
              </g>
            </g>
          )}

          {animateIntro && (
            <g className="hh-pollen-group">
              {POLLEN_SPECKS.map((speck, idx) => (
                <circle
                  key={idx}
                  className="hh-pollen-dot"
                  cx={speck.cx}
                  cy={speck.cy}
                  r={speck.r}
                  style={{ animationDelay: `${speck.delayMs}ms` }}
                />
              ))}
            </g>
          )}

          {/* 0.60 - 1.05s: Side honeycomb cells sequential 35% -> 100% fill */}
          {SIDE_HEX_CELLS.map((cell) => {
            const pts = flatHexPoints(cell.cx, cell.cy, cell.r);
            return (
              <g key={cell.id}>
                {animateIntro && (
                  <>
                    <polygon
                      className="hh-hex-veil"
                      points={pts}
                      style={{ animationDelay: `${cell.delayMs}ms` }}
                    />
                    <polygon
                      className="hh-hex-flash"
                      points={pts}
                      style={{ animationDelay: `${cell.delayMs}ms` }}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* 1.05 - 1.40s: Bottom metrics staggered 60ms pulse + single water ripple */}
          {animateIntro && (
            <g className="hh-bottom-metrics">
              <circle
                className="hh-bottom-pulse"
                cx="314"
                cy="845"
                r="52"
                fill={`url(#${uid}-meal-glow)`}
                style={{ animationDelay: '1050ms' }}
              />
              <circle
                className="hh-bottom-pulse"
                cx="512"
                cy="866"
                r="54"
                fill={`url(#${uid}-water-glow)`}
                style={{ animationDelay: '1110ms' }}
              />
              <ellipse
                className="hh-water-ripple"
                cx="512"
                cy="898"
                rx="22"
                ry="8"
                style={{ animationDelay: '1110ms' }}
              />
              <circle
                className="hh-bottom-pulse"
                cx="708"
                cy="840"
                r="52"
                fill={`url(#${uid}-energy-glow)`}
                style={{ animationDelay: '1170ms' }}
              />
              {STAR_POINTS.map((star, idx) => (
                <circle
                  key={idx}
                  className="hh-star-glint"
                  cx={star.cx}
                  cy={star.cy}
                  r="11"
                  style={{ animationDelay: `${star.delayMs}ms` }}
                />
              ))}
            </g>
          )}

          {/* 1.40s+ Idle: Single-cell reactive flash on task completion / score update */}
          {activePulse && (
            <g key={activePulse.nonce} className="hh-reactive-layer">
              {SIDE_HEX_CELLS.filter(
                (cell) =>
                  reactiveTarget !== null && cell.targets.includes(reactiveTarget),
              ).map((cell) => (
                <polygon
                  key={cell.id}
                  className="hh-hex-reactive"
                  points={flatHexPoints(cell.cx, cell.cy, cell.r)}
                />
              ))}

              {reactiveTarget === 'food' && (
                <circle
                  className="hh-reactive-glow"
                  cx="314"
                  cy="845"
                  r="56"
                  fill={`url(#${uid}-meal-glow)`}
                />
              )}

              {reactiveTarget === 'water' && (
                <>
                  <circle
                    className="hh-reactive-glow"
                    cx="512"
                    cy="866"
                    r="58"
                    fill={`url(#${uid}-water-glow)`}
                  />
                  <ellipse
                    className="hh-water-ripple hh-water-ripple--reactive"
                    cx="512"
                    cy="898"
                    rx="22"
                    ry="8"
                  />
                </>
              )}

              {(reactiveTarget === 'score' || reactiveTarget === 'hive') && (
                <>
                  <circle
                    className="hh-reactive-glow"
                    cx="708"
                    cy="840"
                    r="56"
                    fill={`url(#${uid}-energy-glow)`}
                  />
                  <circle
                    className="hh-reactive-ring"
                    cx="512"
                    cy="512"
                    r="450"
                    fill="none"
                    stroke="#ffe58f"
                    strokeWidth="18"
                  />
                </>
              )}
            </g>
          )}
        </svg>
      </span>
    </span>
  );
}
