import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotionConfig } from 'framer-motion';
import { Loader2, X } from 'lucide-react';
import type { ContributionStatus } from '../types/slambook';
import { Rainbow, Sparkle } from './dream';

// ── RPG dialogue-box button ───────────────────────────────────────────
type Tone = 'dream' | 'plain' | 'quiet';
export function Rpg({
  tone = 'plain',
  children,
  busy = false,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; busy?: boolean }) {
  return (
    <button {...props} disabled={props.disabled || busy} className={`rpg ${tone === 'dream' ? 'rpg-dream' : tone === 'quiet' ? 'rpg-quiet' : ''} ${className}`}>
      {busy ? <Loader2 className="size-[0.9em] animate-spin" aria-hidden /> : <span className="cursor" aria-hidden />}
      <span>{children}</span>
    </button>
  );
}

// ── Status as a constellation: four stars on a dotted thread ─────────
const STOPS = ['Reading', 'Review', 'Approved', 'Paid'] as const;
function stopIndex(status: ContributionStatus): number {
  switch (status) {
    case 'Scoring':
      return 0;
    case 'In Review':
      return 1;
    case 'Approved':
    case 'Paying':
    case 'PayoutFailed':
      return 2;
    case 'Paid':
      return 3;
    default:
      return -1;
  }
}

function Star({ state }: { state: 'done' | 'now' | 'later' }) {
  return (
    <span className="relative grid size-7 place-items-center">
      {state === 'now' && <span className="absolute inset-0 animate-ping rounded-full bg-cloud/80" />}
      <svg viewBox="0 0 24 24" className={`relative size-6 ${state === 'later' ? 'text-ink-soft/60' : 'text-ink'}`} aria-hidden>
        <path
          d="M12 1 C13 8 16 11 23 12 C16 13 13 16 12 23 C11 16 8 13 1 12 C8 11 11 8 12 1 Z"
          fill={state === 'later' ? 'none' : state === 'now' ? '#fbfbff' : 'currentColor'}
          stroke="currentColor"
          strokeWidth={state === 'done' ? 0 : 1.8}
        />
      </svg>
    </span>
  );
}

export function StatusTrack({ status }: { status: ContributionStatus }) {
  if (status === 'Rejected') {
    return <p className="label self-start rounded-md bg-peach/80 px-2 py-1 text-xs">Not accepted</p>;
  }
  const at = stopIndex(status);
  const moving = status !== 'Paid';
  return (
    <ol className="grid w-full max-w-sm grid-cols-4" aria-label={`Status: ${status === 'PayoutFailed' ? 'payout retrying' : status}`}>
      {STOPS.map((label, i) => {
        const state = i < at || (i === at && !moving) ? 'done' : i === at ? 'now' : 'later';
        return (
          <li key={label} className="relative flex flex-col items-center gap-1">
            {i > 0 && (
              <span className="absolute top-3.5 right-1/2 left-[-50%] border-t-2 border-dotted border-ink/30">
                <motion.span
                  className="absolute -top-[2px] left-0 block border-t-2 border-ink"
                  initial={false}
                  animate={{ width: i <= at ? '100%' : '0%' }}
                  transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                />
              </span>
            )}
            <Star state={state} />
            <span className={`label text-[0.68rem] ${state === 'later' ? 'text-ink-soft' : 'text-ink'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** PAID: a rainbow rises, bubbles float off. */
export function PaidSeal({ children }: { children: ReactNode }) {
  const reduce = useReducedMotionConfig();
  return (
    <span className="relative inline-flex flex-col items-center pt-8">
      <motion.span
        className="pointer-events-none absolute top-0 w-28"
        initial={reduce ? false : { clipPath: 'inset(0 100% 0 0)' }}
        animate={{ clipPath: 'inset(0 0% 0 0)' }}
        transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
      >
        <Rainbow className="w-full" />
      </motion.span>
      {!reduce &&
        [0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="pointer-events-none absolute top-6 size-2.5 rounded-full border border-cloud bg-cloud/40"
            style={{ left: `${30 + i * 20}%` }}
            initial={{ y: 0, opacity: 0.9 }}
            animate={{ y: -50 - i * 16, opacity: 0 }}
            transition={{ duration: 2.4, delay: 0.4 + i * 0.5, repeat: Infinity, repeatDelay: 2 }}
            aria-hidden
          />
        ))}
      <motion.span
        initial={reduce ? false : { scale: 0.6, filter: 'blur(6px)' }}
        animate={{ scale: 1, filter: 'blur(0px)' }}
        transition={{ type: 'spring', stiffness: 260, damping: 16 }}
        className="pixel relative inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-dream px-3.5 py-1.5 text-lg text-ink shadow-[0_10px_24px_-10px_rgb(217_58_133/0.8)]"
      >
        <Sparkle className="size-3.5 text-ink" />
        {children}
      </motion.span>
    </span>
  );
}

// ── Toasts as RPG text boxes that type themselves out ───────────────
interface Toast {
  id: number;
  text: string;
  tone: 'ink' | 'alert';
}
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

function Typed({ text }: { text: string }) {
  const reduce = useReducedMotionConfig();
  const [n, setN] = useState(reduce ? text.length : 0);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setN((v) => (v >= text.length ? v : v + 1)), 18);
    return () => clearInterval(t);
  }, [text, reduce]);
  return (
    <span>
      <span>{text.slice(0, n)}</span>
      <span className="invisible">{text.slice(n)}</span>
    </span>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'ink') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ y: 30, opacity: 0, filter: 'blur(6px)' }}
              animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
              exit={{ y: 10, opacity: 0, filter: 'blur(6px)', transition: { duration: 0.25 } }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              className={`rpg pointer-events-auto max-w-xl cursor-default !normal-case !tracking-normal ${t.tone === 'alert' ? '!border-dream-deep' : ''}`}
            >
              <span className="pixel text-dream" aria-hidden>*</span>
              <span className="font-sans text-base font-bold"><Typed text={t.text} /></span>
              <button aria-label="Dismiss" className="ml-2 opacity-60 hover:opacity-100" onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}>
                <X className="size-4" strokeWidth={3} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
