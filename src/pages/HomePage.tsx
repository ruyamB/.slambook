import { useRef } from 'react';
import { motion, useReducedMotionConfig, useScroll, useTransform } from 'framer-motion';
import { Link } from 'react-router-dom';
import { WalletButton } from '../components/WalletButton';
import { useSlambookAuth } from '../hooks/useSlambookAuth';
import { Cloud, DreamIn, Eye, Magnetic, Rainbow, Sparkle } from '../components/dream';

export default function HomePage() {
  const { walletAddress } = useSlambookAuth();
  const reduce = useReducedMotionConfig();
  const heroRef = useRef<HTMLElement>(null);
  // Sky descent: as you scroll, the headline floats up and away, the cloud bank sinks,
  // and the memories rise through it.
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const headY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -140]);
  const headBlur = useTransform(scrollYProgress, [0, 0.7], ['blur(0px)', reduce ? 'blur(0px)' : 'blur(6px)']);
  const bankY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 160]);
  const memY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -260]);

  return (
    <>
      {/* ── First viewport: the sky, then down into the memories ─────── */}
      <section ref={heroRef} className="relative isolate z-10 h-[max(calc(100dvh-5rem),44rem)] overflow-x-clip" aria-labelledby="hook">
        <motion.div style={{ y: headY, filter: headBlur }} className="relative z-10 mx-auto flex max-w-5xl flex-col items-center px-5 pt-[9vh] text-center">
          <DreamIn>
            <h1 id="hook" className="pixel text-balance text-[clamp(2.8rem,7vw,6.5rem)] [text-shadow:0_2px_0_#fbfbff,0_0_40px_rgb(255_255_255/0.7)]">
              your scribbles
              <br />
              are worth <span className="relative inline-block text-dream-deep">something<Sparkle className="absolute -top-4 -right-6 size-8 text-cloud" /></span>
            </h1>
          </DreamIn>
          <DreamIn delay={0.15}>
            <p className="whisper mt-3 text-[clamp(1.4rem,2.4vw,2rem)] text-ink-soft">you wrote in the margins once. remember?</p>
            <p className="mx-auto mt-4 max-w-[46ch] text-lg leading-snug sm:text-xl">
              Snap a page you wrote on. We measure your marks, a person reads them, and <b>x402</b> pays you <b>USDC</b> on Algorand.
            </p>
          </DreamIn>
          <DreamIn delay={0.3} className="mt-8 flex flex-col items-center gap-3">
            {walletAddress ? (
              <Magnetic strength={0.18}>
                <Link to="/dashboard" className="rpg rpg-dream px-7 py-5 text-xl sm:text-2xl">
                  <span className="cursor" aria-hidden />
                  <span>Upload a page</span>
                </Link>
              </Magnetic>
            ) : (
              <WalletButton size="xl" />
            )}
            <span className="label text-xs text-ink-soft">free · algorand testnet · about a minute</span>
          </DreamIn>
        </motion.div>

        {/* Memories rising up through the cloud bank */}
        <motion.div style={{ y: memY }} className="absolute inset-x-0 bottom-[-8rem] z-0 flex items-end justify-center gap-6 px-4 sm:gap-12" aria-label="Example payout">
          <MemoryPeek className="hidden [--tilt:-6deg] sm:block" delay={0}>
            <div className="h-full bg-[#f4efe2] bg-[repeating-linear-gradient(180deg,transparent_0_14px,rgb(58_53_80/0.28)_14px_17px)] bg-[length:70%_100%] bg-[position:20%_18px] bg-no-repeat" />
          </MemoryPeek>
          <figure className="memory animate-bob relative w-[16rem] [--tilt:2deg] sm:w-[19rem]">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[3px] bg-[#f4efe2]">
              <MarginSketch />
              <Eye className="absolute top-2 right-2 w-12" />
            </div>
            <figcaption className="mt-3 flex items-end justify-between px-1">
              <span>
                <span className="label block text-[0.65rem] text-ink-soft">example · margin notes</span>
                <span className="pixel num text-5xl">82</span>
                <span className="label text-xs"> / 100</span>
              </span>
              <span className="text-right">
                <span className="label block text-[0.65rem] text-ink-soft">× 0.01 × 1.45</span>
                <span className="pixel num rounded-full border-2 border-ink bg-dream px-3 py-0.5 text-2xl text-ink">1.19<span className="label ml-1 text-[0.55em] tracking-wider">USDC</span></span>
              </span>
            </figcaption>
            <Rainbow className="absolute -top-14 -right-10 w-28 rotate-12" />
          </figure>
          <MemoryPeek className="hidden [--tilt:4deg] sm:block" delay={1.2}>
            <div className="relative h-full bg-[#efe9dc]">
              <span className="hand absolute top-6 left-4 -rotate-6 text-2xl text-[#2a3fa8]">for my girl —</span>
              <span className="hand absolute top-14 left-8 -rotate-3 text-2xl text-[#2a3fa8]">love, mum. 2004</span>
            </div>
          </MemoryPeek>
        </motion.div>

        {/* The cloud bank the memories rise through */}
        <motion.div style={{ y: bankY }} className="pointer-events-none absolute inset-x-[-6%] bottom-[-9rem] z-[1] h-72" aria-hidden>
          <Cloud shape={0} className="absolute bottom-0 left-0 w-[30%] min-w-64" />
          <Cloud shape={2} className="absolute bottom-[-1.5rem] left-[22%] w-[34%] min-w-72" />
          <Cloud shape={1} className="absolute bottom-0 left-[46%] w-[30%] min-w-64" />
          <Cloud shape={0} className="absolute bottom-[-1rem] right-0 w-[30%] min-w-64" />
        </motion.div>
        <p className="whisper absolute inset-x-0 bottom-3 z-[2] text-center text-xl text-ink-soft max-sm:hidden">scroll down into the memories</p>
      </section>

      {/* ── How it pays: one continuous passage across the sky ─────── */}
      <section id="how" className="relative mx-auto max-w-6xl px-5 pt-40 pb-10 sm:px-10" aria-labelledby="how-h">
        <h2 id="how-h" className="pixel text-center text-[clamp(2.2rem,4.5vw,3.6rem)]">how a scribble becomes money</h2>
        <DreamPassage />
        <div className="rpg mx-auto mt-14 flex w-full max-w-xl cursor-default flex-col items-start gap-2 !p-6 !normal-case !tracking-normal hover:!translate-y-0">
          <p className="pixel num text-[clamp(1.8rem,4vw,2.6rem)] text-dream-deep">score × 0.01 × type</p>
          <p className="font-sans text-base font-normal">Margin notes ×1.45 · Inscriptions ×1.2 · Whole pages ×1. Paid in USDC, straight to your wallet.</p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 py-16 text-center sm:px-10">
        <p className="pixel text-[clamp(2.6rem,6vw,5rem)]">go find that page.</p>
        <p className="whisper mt-2 text-2xl text-ink-soft">it's still there, in the margin.</p>
        <div className="mt-8 flex justify-center">
          {walletAddress ? (
            <Link to="/dashboard" className="rpg rpg-dream text-xl"><span className="cursor" aria-hidden /><span>Upload a page</span></Link>
          ) : (
            <WalletButton />
          )}
        </div>
      </section>
    </>
  );
}

/**
 * The story as one scene: a page drops through a door in the clouds, an eye
 * reads it, a star lights when a person checks, a rainbow pays.
 */
function MemoryPeek({ children, className = '', delay }: { children: React.ReactNode; className?: string; delay: number }) {
  return (
    <div className={`memory animate-bob h-60 w-44 ${className}`} style={{ animationDelay: `${delay}s` }} aria-hidden>
      {children}
    </div>
  );
}

function DreamPassage() {
  const reduce = useReducedMotionConfig();
  // Beats float at different heights and scales along the thread, like things seen in a dream.
  const beats = [
    { key: 'door', title: 'snap a page', text: 'margins, underlines, inscriptions', lift: 'md:mt-0', art: 'h-52' },
    { key: 'eye', title: 'an eye measures it', text: '6 marks, 0 to 10, in a second', lift: 'md:mt-24', art: 'h-40' },
    { key: 'star', title: 'a person checks', text: 'kept, raised or lowered', lift: 'md:mt-6', art: 'h-28' },
    { key: 'rainbow', title: 'x402 pays you', text: 'USDC, with a receipt', lift: 'md:mt-32', art: 'h-36' },
  ] as const;
  return (
    <div className="relative mt-12">
      {/* the dream-thread joining the beats */}
      <svg className="pointer-events-none absolute inset-x-[6%] top-10 hidden h-64 w-[88%] md:block" viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden>
        <motion.path
          d="M60 80 C 180 40, 220 240, 380 200 S 560 40, 640 90 S 820 280, 960 220"
          fill="none"
          stroke="#2a2766"
          strokeOpacity="0.35"
          strokeWidth="2.5"
          strokeDasharray="3 10"
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 2.4, ease: 'easeInOut' }}
        />
      </svg>
      <ol className="relative grid gap-14 md:grid-cols-[1.25fr_1.3fr_0.8fr_1fr] md:items-start md:gap-4">
        {beats.map((b, i) => (
          <motion.li
            key={b.key}
            className={`flex flex-col items-center text-center ${b.lift}`}
            initial={reduce ? false : { y: 28 }}
            whileInView={{ y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 1, delay: i * 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className={`relative grid w-full place-items-center ${b.art}`}>
              {b.key === 'door' && <DoorDrop />}
              {b.key === 'eye' && <Eye className="w-48 drop-shadow-[0_14px_24px_rgb(42_39_102/0.25)]" />}
              {b.key === 'star' && (
                <span className="relative grid place-items-center">
                  <span className="absolute size-20 rounded-full bg-cloud/70 blur-xl" />
                  <Sparkle className="relative size-14 text-ink" />
                </span>
              )}
              {b.key === 'rainbow' && <Rainbow className="w-44" />}
            </div>
            <h3 className="pixel mt-3 text-3xl">{b.title}</h3>
            <p className="whisper mt-1 text-xl text-ink-soft">{b.text}</p>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

/** A tall door in the clouds; a page slips through it and falls out toward the eye. */
function DoorDrop() {
  const reduce = useReducedMotionConfig();
  return (
    <div className="relative h-48 w-32">
      <div className="absolute inset-0 rounded-t-full border-[3px] border-ink bg-[radial-gradient(ellipse_at_50%_30%,#ffffff,#e8e6fb_60%,#cfc3f2)] shadow-[0_0_50px_-6px_rgb(255_255_255/0.95)]" />
      <motion.div
        className="memory absolute left-1/2 top-6 z-10 h-16 w-12 !p-1"
        style={{ x: '-50%' }}
        animate={reduce ? undefined : { y: [0, 40, 150], x: ['-50%', '-30%', '60%'], rotate: [-8, 4, 22], opacity: [0, 1, 0] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeIn', times: [0, 0.35, 1] }}
        aria-hidden
      >
        <div className="h-full w-full bg-[repeating-linear-gradient(180deg,#cdc6b4_0_2px,transparent_2px_5px)]" />
        <span className="hand absolute -right-1 bottom-0 rotate-[-12deg] text-[10px] leading-none text-[#2a3fa8]">yes!</span>
      </motion.div>
    </div>
  );
}

/** A real (public-domain) page with handwriting in the margin, for the example polaroid. */
function MarginSketch() {
  const lines = [
    'It is a truth universally',
    'acknowledged, that a single',
    'man in possession of a good',
    'fortune, must be in want of',
    'a wife. However little known',
    'the feelings or views of such',
    'a man may be on his first',
    'entering a neighbourhood,',
    'this truth is so well fixed',
    'in the minds of the families',
  ];
  return (
    <svg viewBox="0 0 320 240" className="absolute inset-0 size-full" aria-hidden>
      <text fontFamily="Georgia, 'Times New Roman', serif" fontSize="12.5" fill="#3a3550">
        {lines.map((l, i) => (
          <tspan key={i} x="26" y={30 + i * 19}>{l}</tspan>
        ))}
      </text>
      <path d="M26 52 q 85 6 168 -2" stroke="#d93a85" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M22 98 l -6 0 l 0 40 l 6 0" stroke="#2a3fa8" strokeWidth="2" fill="none" />
      <text fontFamily="'Nanum Pen Script', cursive" fontSize="24" fill="#2a3fa8" transform="rotate(-9 238 92)">
        <tspan x="214" y="92">so true!!</tspan>
      </text>
      <text fontFamily="'Nanum Pen Script', cursive" fontSize="21" fill="#2a3fa8" transform="rotate(-5 230 168)">
        <tspan x="214" y="160">— dad,</tspan>
        <tspan x="226" y="180">summer '98</tspan>
      </text>
    </svg>
  );
}
