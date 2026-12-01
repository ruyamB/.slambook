import { useEffect, useId, useRef, type ReactNode } from 'react';
import { motion, useMotionValue, useReducedMotionConfig, useSpring, useTransform } from 'framer-motion';

// ── Clouds ────────────────────────────────────────────────────────────
// Authored puffs: overlapping ellipses softened by blur and a touch of turbulence.
const SHAPES: [number, number, number, number][][] = [
  [[60, 70, 60, 34], [110, 52, 52, 40], [160, 66, 58, 32], [118, 84, 96, 26]],
  [[50, 66, 44, 26], [92, 50, 46, 36], [140, 58, 40, 30], [180, 70, 40, 22], [112, 80, 90, 22]],
  [[70, 60, 70, 30], [130, 46, 50, 34], [170, 64, 46, 24], [116, 78, 104, 22]],
];

export function Cloud({ shape = 0, className = '', opacity = 1 }: { shape?: number; className?: string; opacity?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 230 120" className={className} aria-hidden style={{ opacity }}>
      <defs>
        <filter id={`c${id}`} x="-20%" y="-30%" width="140%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed={shape + 3} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="9" />
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.45" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e7e4fb" />
        </linearGradient>
      </defs>
      <g filter={`url(#c${id})`} fill={`url(#g${id})`}>
        {SHAPES[shape % SHAPES.length].map(([cx, cy, rx, ry], i) => (
          <ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} />
        ))}
      </g>
    </svg>
  );
}

function CloudBand({ speed, top, scale, opacity, shapes }: { speed: 'drift' | 'drift-slow'; top: string; scale: number; opacity: number; shapes: number[] }) {
  // Two identical halves so translateX(-50%) loops seamlessly.
  const half = (
    <div className="flex w-1/2 shrink-0 justify-around">
      {shapes.map((s, i) => (
        <Cloud key={i} shape={s} opacity={opacity} className="shrink-0" />
      ))}
    </div>
  );
  return (
    <div
      className={`absolute left-0 flex w-[200%] ${speed === 'drift' ? 'animate-drift' : 'animate-drift-slow'}`}
      style={{ top, ['--tw-scale' as string]: scale }}
      aria-hidden
    >
      <div className="flex w-full [&_svg]:w-[calc(15rem*var(--tw-scale))]">
        {half}
        {half}
      </div>
    </div>
  );
}

/** The whole-app sky: gradient air, sun bloom, three drifting cloud layers, grain, and a light that follows you. */
export function Sky({ tone = 'day' }: { tone?: 'day' | 'dusk' }) {
  const reduce = useReducedMotionConfig();
  const x = useMotionValue(0.7);
  const y = useMotionValue(0.2);
  const sx = useSpring(x, { stiffness: 40, damping: 18 });
  const sy = useSpring(y, { stiffness: 40, damping: 18 });
  const bg = useTransform([sx, sy], ([a, b]) =>
    `radial-gradient(38rem 30rem at ${(a as number) * 100}% ${(b as number) * 100}%, rgb(255 255 255 / 0.55), transparent 70%)`,
  );

  useEffect(() => {
    if (reduce) return;
    const onMove = (e: PointerEvent) => {
      x.set(e.clientX / window.innerWidth);
      y.set(e.clientY / window.innerHeight);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [reduce, x, y]);

  const air =
    tone === 'day'
      ? 'linear-gradient(180deg, #9fc2ec 0%, #b7d2f2 38%, #cfc3f2 78%, #d8cdf3 100%)'
      : 'linear-gradient(180deg, #8fa9de 0%, #a9b5e8 40%, #c4b8ec 80%, #cdc3ee 100%)';

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden style={{ background: air }}>
      <div className="absolute -top-40 right-[12%] size-[34rem] rounded-full bg-[radial-gradient(circle,rgb(255_250_235/0.85),rgb(255_236_246/0.35)_45%,transparent_70%)]" />
      <CloudBand speed="drift-slow" top="6%" scale={1.6} opacity={0.55} shapes={[0, 2, 1, 0]} />
      <CloudBand speed="drift" top="34%" scale={1.1} opacity={0.75} shapes={[1, 0, 2]} />
      <CloudBand speed="drift" top="70%" scale={2.2} opacity={0.9} shapes={[2, 1]} />
      <motion.div className="absolute inset-0" style={{ background: bg }} />
      <svg className="absolute inset-0 size-full opacity-[0.07] mix-blend-multiply">
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </div>
  );
}

// ── Small dream objects ──────────────────────────────────────────────
export function Sparkle({ className = '', twinkle = true, delay = 0 }: { className?: string; twinkle?: boolean; delay?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={`${twinkle ? 'animate-twinkle' : ''} ${className}`} style={{ animationDelay: `${delay}s` }} aria-hidden>
      <path d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0 Z" fill="currentColor" />
    </svg>
  );
}

/** The eye that reads your page. Its pupil follows the pointer; the lid blinks now and then. */
export function Eye({ className = '' }: { className?: string }) {
  const reduce = useReducedMotionConfig();
  const ref = useRef<SVGSVGElement>(null);
  const px = useSpring(0, { stiffness: 120, damping: 14 });
  const py = useSpring(0, { stiffness: 120, damping: 14 });
  useEffect(() => {
    if (reduce) return;
    const onMove = (e: PointerEvent) => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      px.set((dx / d) * Math.min(7, d / 30));
      py.set((dy / d) * Math.min(4, d / 40));
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [reduce, px, py]);
  return (
    <svg ref={ref} viewBox="0 0 64 36" className={className} aria-hidden>
      <motion.g
        style={{ originX: '50%', originY: '50%' }}
        animate={reduce ? undefined : { scaleY: [1, 0.08, 1] }}
        transition={{ duration: 0.26, repeat: Infinity, repeatDelay: 3.6, ease: 'easeInOut' }}
      >
        <path d="M2 18 C14 3 50 3 62 18 C50 33 14 33 2 18 Z" fill="#fbfbff" stroke="#2a2766" strokeWidth="2.5" />
        <motion.g style={{ x: px, y: py }}>
          <circle cx="32" cy="18" r="9" fill="#86aee3" />
          <circle cx="32" cy="18" r="4.5" fill="#2a2766" />
          <circle cx="35" cy="15" r="1.8" fill="#fbfbff" />
        </motion.g>
      </motion.g>
    </svg>
  );
}

export function Rainbow({ className = '' }: { className?: string }) {
  const bands = ['#ffb3c7', '#ffd6a8', '#fff1a8', '#c4ecda', '#b4d4f5', '#cfc3f2'];
  return (
    <svg viewBox="0 0 200 104" className={className} aria-hidden>
      {bands.map((c, i) => (
        <path key={c} d={`M${10 + i * 9} 100 A ${90 - i * 9} ${90 - i * 9} 0 0 1 ${190 - i * 9} 100`} fill="none" stroke={c} strokeWidth="9" strokeLinecap="round" />
      ))}
    </svg>
  );
}

/** Pulls its child gently toward the pointer. */
export function Magnetic({ children, strength = 0.25, className = '' }: { children: ReactNode; strength?: number; className?: string }) {
  const reduce = useReducedMotionConfig();
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(0, { stiffness: 220, damping: 16 });
  const y = useSpring(0, { stiffness: 220, damping: 16 });
  return (
    <motion.div
      ref={ref}
      className={`inline-block ${className}`}
      style={{ x, y }}
      onPointerMove={(e) => {
        if (reduce) return;
        const r = ref.current!.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * strength);
        y.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}

/** Text that drifts into focus, like waking. */
export function DreamIn({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotionConfig();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { filter: 'blur(10px)', y: 14 }}
      animate={{ filter: 'blur(0px)', y: 0 }}
      transition={{ duration: 1.1, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
