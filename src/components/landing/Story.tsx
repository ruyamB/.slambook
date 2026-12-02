import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const BEATS = [
  { title: 'Snap the page.', body: 'One photo of a page you wrote in. Margins, underlines, an inscription.' },
  { title: 'Measured in a second.', body: 'Six marks, read from the ink itself. No AI model reads your notes.' },
  { title: 'Priced by the treasury.', body: 'The quote scales with what the treasury holds, so it can always pay.' },
  { title: 'Paid over x402.', body: 'USDC lands in your wallet, with a receipt on Algorand.' },
] as const;

const MARKS: [string, number][] = [
  ['Handwriting', 72], ['Margin notes', 84], ['Amount of marking', 51], ['Colour & doodles', 66], ['Age & layers', 43], ['Photo quality', 95],
];

function useMedia(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** A printed page with a reader's ballpoint notes in its margin. */
function PageArt({ className, boxes = false }: { className?: string; boxes?: boolean }) {
  return (
    <svg viewBox="0 0 300 380" className={cn('h-auto w-full', className)} role="img" aria-label="A printed page with handwritten notes in the margin">
      <rect width="300" height="380" rx="6" fill="#fbfaf7" stroke="var(--border)" />
      {Array.from({ length: 17 }, (_, i) => (
        <rect key={i} x="78" y={44 + i * 18} width={i % 5 === 4 ? 120 : 190 - (i % 3) * 14} height="5" rx="2" fill="#c9cdd4" />
      ))}
      <g fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round">
        <path d="M80 110 Q 170 116 262 108" />
        {Array.from({ length: 6 }, (_, i) => (
          <path key={i} d={`M20 ${150 + i * 16} q 6 -7 12 0 t 12 0 t 12 0 t 12 0`} />
        ))}
        <path d="M84 300 q 40 -14 70 0" />
      </g>
      {boxes && (
        <g fill="none" stroke="var(--foreground)" strokeDasharray="4 3" strokeWidth="1">
          <rect className="st-box" x="12" y="138" width="60" height="104" rx="3" />
          <rect className="st-box" x="74" y="100" width="194" height="18" rx="3" />
        </g>
      )}
    </svg>
  );
}

function Readout({ step }: { step: 1 | 2 | 3 }) {
  if (step === 1) {
    return (
      <ul className="flex flex-col gap-2.5">
        {MARKS.map(([label, v]) => (
          <li key={label} className="flex flex-col gap-1">
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">{label}</span><span className="num font-medium">{(v / 10).toFixed(1)}</span></div>
            <div className="h-1 rounded-full bg-muted"><div className="st-bar h-full origin-left rounded-full bg-foreground/80" style={{ width: `${v}%` }} /></div>
          </li>
        ))}
      </ul>
    );
  }
  if (step === 2) {
    return (
      <div className="flex flex-col gap-4">
        <p className="num rounded-lg bg-canvas px-3 py-2 text-sm">72 × 0.01 × 1.45 × 0.40</p>
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Treasury health</span><span className="num font-medium">0.40×</span></div>
          <div className="h-1.5 rounded-full bg-muted"><div className="st-gauge h-full origin-left rounded-full bg-primary" style={{ width: '40%' }} /></div>
        </div>
        <div className="flex items-baseline justify-between border-t pt-3">
          <span className="text-sm text-muted-foreground">Quote</span>
          <span className="figure text-2xl font-semibold">0.42 <span className="text-sm font-normal text-muted-foreground">USDC</span></span>
        </div>
      </div>
    );
  }
  return (
    <ol className="flex flex-col gap-2 text-sm">
      {['402 Payment Required', 'Treasury signs the transfer', 'Facilitator settles on Algorand', 'Receipt returned'].map((s) => (
        <li key={s} className="st-row flex items-center gap-2.5">
          <span className="flex size-5 items-center justify-center rounded-full bg-settled-soft text-settled"><Check className="size-3" /></span>
          {s}
        </li>
      ))}
      <li className="mt-2 flex items-baseline justify-between border-t pt-3">
        <span className="text-muted-foreground">Paid</span>
        <span className="figure text-2xl font-semibold text-settled">0.42 <span className="text-sm font-normal text-muted-foreground">USDC</span></span>
      </li>
    </ol>
  );
}

/** Desktop: a pinned, scrubbed story. Elsewhere (and with reduced motion): four plain steps. */
export function Story() {
  const pinned = useMedia('(min-width: 1024px) and (prefers-reduced-motion: no-preference)');
  return pinned ? <PinnedStory /> : <StaticStory />;
}

function PinnedStory() {
  const root = useRef<HTMLElement>(null);
  const score = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    const counter = { v: 0 };
    const tl = gsap.timeline({
      defaults: { ease: 'power2.out', duration: 1 },
      scrollTrigger: { trigger: root.current, start: 'top top', end: '+=320%', pin: true, scrub: 0.6 },
    });
    // Beat 1: the page arrives.
    tl.from('.st-page', { yPercent: 14, rotate: -3, autoAlpha: 0 })
      .to('.st-beat-0', { autoAlpha: 0, y: -16, duration: 0.5 }, '+=0.6')
      // Beat 2: measured.
      .fromTo('.st-beat-1', { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.5 })
      .fromTo('.st-box', { autoAlpha: 0 }, { autoAlpha: 1, stagger: 0.15, duration: 0.4 }, '<')
      .fromTo('.st-panel-1', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, '<')
      .fromTo('.st-bar', { scaleX: 0 }, { scaleX: 1, stagger: 0.08, duration: 0.8 }, '<')
      .to(counter, { v: 72, duration: 1, ease: 'none', onUpdate: () => { if (score.current) score.current.textContent = String(Math.round(counter.v)); } }, '<')
      .to(['.st-beat-1', '.st-panel-1'], { autoAlpha: 0, duration: 0.4 }, '+=0.6')
      // Beat 3: priced.
      .fromTo('.st-beat-2', { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.5 })
      .fromTo('.st-panel-2', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, '<')
      .fromTo('.st-gauge', { scaleX: 0 }, { scaleX: 1, duration: 0.8 }, '<')
      .to(['.st-beat-2', '.st-panel-2'], { autoAlpha: 0, duration: 0.4 }, '+=0.6')
      // Beat 4: paid.
      .fromTo('.st-beat-3', { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.5 })
      .fromTo('.st-panel-3', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, '<')
      .fromTo('.st-row', { autoAlpha: 0, x: -8 }, { autoAlpha: 1, x: 0, stagger: 0.2, duration: 0.4 }, '<')
      .to({}, { duration: 0.5 });
  }, { scope: root });

  return (
    <section ref={root} className="relative flex h-dvh items-center bg-canvas" aria-label="How a page gets paid">
      <div className="mx-auto grid w-full max-w-7xl grid-cols-12 items-center gap-10 px-8">
        <div className="relative col-span-5 min-h-56">
          {BEATS.map((b, i) => (
            <div key={b.title} className={cn(`st-beat-${i} absolute inset-x-0 top-0`, i > 0 && 'invisible')}>
              <p className="num text-sm text-muted-foreground">{i + 1} of 4</p>
              <h2 className="display mt-3 text-[clamp(2.5rem,4.5vw,4rem)]">{b.title}</h2>
              <p className="mt-5 max-w-md text-lg text-muted-foreground">{b.body}</p>
            </div>
          ))}
        </div>
        <div className="col-span-7">
          <div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)] gap-6 rounded-2xl border bg-background p-6 shadow-[0_1px_2px_rgb(13_17_23/0.04),0_24px_48px_-24px_rgb(13_17_23/0.18)]">
            <div className="st-page">
              <PageArt boxes />
            </div>
            <div className="flex flex-col">
              <div className="flex items-baseline justify-between border-b pb-4">
                <span className="text-sm text-muted-foreground">Score</span>
                <span className="figure text-4xl font-semibold tracking-tight"><span ref={score}>0</span><span className="text-base font-normal text-muted-foreground">/100</span></span>
              </div>
              <div className="relative mt-5 flex-1">
                {([1, 2, 3] as const).map((s) => (
                  <div key={s} className={`st-panel-${s} invisible absolute inset-0`}>
                    <Readout step={s} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StaticStory() {
  return (
    <section className="bg-canvas py-20" aria-label="How a page gets paid">
      <ol className="mx-auto grid max-w-3xl gap-6 px-5 sm:px-8">
        {BEATS.map((b, i) => (
          <li key={b.title} className="rounded-2xl border bg-background p-6">
            <p className="num text-sm text-muted-foreground">{i + 1} of 4</p>
            <h2 className="display mt-2 text-3xl">{b.title}</h2>
            <p className="mt-3 text-muted-foreground">{b.body}</p>
            <div className="mt-6">
              {i === 0 ? <PageArt className="max-w-56" /> : <Readout step={i as 1 | 2 | 3} />}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
