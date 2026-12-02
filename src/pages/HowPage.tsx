import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { DIMENSION_LABELS } from '../types/slambook';
import { DreamIn, Eye, Rainbow, Sparkle } from '../components/dream';

/** Weight of each mark for margin notes, in percent (mirrors TYPE_WEIGHTS.marginalia in server/services/rubric.ts). */
const MARGIN_WEIGHT: Record<keyof typeof DIMENSION_LABELS, number> = {
  handwriting: 30, margins: 30, effort: 20, visualCharacter: 10, temporalDepth: 10, photoQuality: 0,
};

const DIM_HELP: Record<keyof typeof DIMENSION_LABELS, string> = {
  handwriting: 'How much of the page is your writing, not the print.',
  effort: 'How much is marked, and how far across the page it reaches.',
  margins: 'Ink out in the margins, beyond the printed block.',
  visualCharacter: 'Pen colours, underlines, doodles.',
  temporalDepth: 'Paper age and layers: pencil, several pens, years of reading.',
  photoQuality: 'Sharp, bright, no glare. It scales confidence and costs at most 15%.',
};

export default function HowPage() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }, [hash]);

  return (
    <div className="mx-auto max-w-5xl px-5 pt-10 pb-16 sm:px-10">
      <DreamIn>
        <h1 className="pixel text-[clamp(3.2rem,9vw,7rem)]">how it pays</h1>
        <p className="whisper mt-1 text-2xl text-ink-soft">a short dream about money.</p>
      </DreamIn>

      <section className="mt-12 grid gap-6 md:grid-cols-[1.1fr_1fr]" aria-labelledby="money">
        <div className="rpg block cursor-default !p-6 !normal-case !tracking-normal hover:!translate-y-0">
          <h2 id="money" className="pixel text-4xl">the math</h2>
          <p className="pixel num mt-4 text-[clamp(1.8rem,4vw,2.8rem)] text-dream-deep">score × 0.01 × type</p>
          <ul className="mt-4 grid gap-1 font-sans text-lg font-bold">
            <li className="flex justify-between"><span>Margin notes</span><span className="num">×1.45</span></li>
            <li className="flex justify-between"><span>Inscription</span><span className="num">×1.2</span></li>
            <li className="flex justify-between"><span>Whole page</span><span className="num">×1</span></li>
          </ul>
          <p className="whisper mt-4 text-xl text-ink-soft [text-shadow:none]">75 / 100 on margin notes → 1.0875 USDC</p>
        </div>
        <div className="cloudpane relative overflow-hidden p-6">
          <Rainbow className="absolute -top-2 -right-6 w-36 opacity-80" />
          <h2 className="pixel text-4xl">the payment</h2>
          <p className="mt-4 max-w-[52ch] text-lg">
            When a reviewer approves your score, the Slambook treasury pays you through <b>x402</b>, the open HTTP payment protocol. The USDC settles on <b>Algorand testnet</b>, and your page links to the receipt.
          </p>
          <p className="mt-3 max-w-[52ch] text-lg">Your wallet accepts testnet USDC once (asset 10458941). The dashboard asks with one tap.</p>
        </div>
      </section>

      <section className="mt-16" aria-labelledby="marks">
        <div className="flex items-end gap-4">
          <h2 id="marks" className="pixel text-5xl">the six marks</h2>
          <Eye className="mb-1 w-14" />
        </div>
        <p className="mt-2 max-w-[60ch] text-lg">No AI model reads your page. We measure the photo itself, in about a second, and turn six marks into a score. Each type weighs them differently. Then a person reads it and adds up to ±20 for meaning: does it talk back to the book, have an idea, sound like you? Nobody is paid until a person has looked.</p>
        {/* One RPG stat sheet: each mark, what it means, and its weight in margin notes. */}
        <div className="cloudpane mt-8 p-5 sm:p-7">
          <div className="flex items-baseline justify-between border-b-2 border-dotted border-ink/30 pb-3">
            <p className="label text-xs text-ink-soft">mark</p>
            <p className="label text-xs text-ink-soft">weight in margin notes</p>
          </div>
          <dl className="divide-y-2 divide-dotted divide-ink/20">
            {(Object.keys(DIMENSION_LABELS) as (keyof typeof DIMENSION_LABELS)[]).map((k, i) => (
              <div key={k} className="grid gap-1 py-3.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
                <div>
                  <dt className="flex items-center gap-2">
                    <Sparkle className="size-3.5 text-dream" delay={i * 0.3} />
                    <span className="pixel text-2xl">{DIMENSION_LABELS[k]}</span>
                  </dt>
                  <dd className="mt-0.5 text-base">{DIM_HELP[k]}</dd>
                </div>
                <dd className="flex items-center gap-1" aria-label={k === 'photoQuality' ? 'scales confidence' : `${MARGIN_WEIGHT[k]} percent`}>
                  {k === 'photoQuality' ? (
                    <span className="label text-[0.68rem] text-ink-soft">scales confidence</span>
                  ) : (
                    <>
                      {Array.from({ length: 10 }, (_, p) => (
                        <motion.span
                          key={p}
                          className={`h-3 w-2 rounded-[2px] ${p < Math.round(MARGIN_WEIGHT[k] / 10) ? 'bg-ink' : 'bg-haze'}`}
                          initial={false}
                          whileInView={{ scaleY: [0.4, 1] }}
                          viewport={{ once: true }}
                          transition={{ delay: p * 0.03 }}
                        />
                      ))}
                      <span className="label num ml-2 w-9 text-right text-xs">{MARGIN_WEIGHT[k]}%</span>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-2 grid gap-1 border-t-2 border-ink/30 pt-4 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
            <div>
              <p className="flex items-center gap-2">
                <Sparkle className="size-3.5 text-dream-deep" twinkle={false} />
                <span className="pixel text-2xl">meaning</span>
              </p>
              <p className="mt-0.5 text-base">Talking back to the text, an idea, a person, real names and dates. Pixels can't see this, so a person judges it.</p>
            </div>
            <p className="pixel num text-3xl text-dream-deep">±20</p>
          </div>
        </div>
      </section>

      <section id="privacy" className="cloudpane mt-16 scroll-mt-28 p-6" aria-labelledby="privacy-h">
        <h2 id="privacy-h" className="pixel text-4xl">privacy</h2>
        <ul className="mt-4 grid max-w-[65ch] list-disc gap-2 pl-5 text-lg">
          <li>We store your wallet address, the photos you upload, and their scores.</li>
          <li>Photos are measured on our own server and seen by the reviewer. They never leave Slambook and are never shown publicly.</li>
          <li>Payouts are public on the blockchain, like every Algorand transaction.</li>
          <li>We never hold your keys. Your wallet signs everything.</li>
        </ul>
      </section>
    </div>
  );
}
