import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotionConfig as useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Plus, RotateCcw } from 'lucide-react';
import { useSlambookAuth } from '../hooks/useSlambookAuth';
import { PaidSeal, Rpg, StatusTrack, useToast } from '../components/ui';
import { reasonText } from '../lib/payoutReasons';
import { DreamIn, Eye, Sparkle } from '../components/dream';
import { ALGORAND, formatUsdc } from '../config/algorand';
import type { ContributionType, SlambookContribution } from '../types/slambook';

const TYPES: { id: ContributionType; label: string; hint: string }[] = [
  { id: 'marginalia', label: 'Margin notes', hint: '×1.45' },
  { id: 'pages', label: 'Whole page', hint: '×1' },
  { id: 'memory', label: 'Inscription', hint: '×1.2' },
];

export default function DashboardPage() {
  const { ready, walletAddress, contributions, usdcBaseUnits, usdcOptedIn, enableUsdc, authError, clearError } = useSlambookAuth();
  const toast = useToast();

  useEffect(() => {
    if (authError) {
      toast(authError, 'alert');
      clearError();
    }
  }, [authError, toast, clearError]);

  if (ready && !walletAddress) return <Navigate to="/" replace />;

  const earned = contributions.filter((c) => c.status === 'Paid').reduce((s, c) => s + Number(c.rewardBaseUnits ?? 0), 0);

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 pb-16 sm:px-10">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <DreamIn>
          <h1 className="pixel text-[clamp(3rem,8vw,6rem)]">my pages</h1>
          <p className="whisper text-2xl text-ink-soft">welcome back.</p>
        </DreamIn>
        <dl className="flex gap-8">
          <div>
            <dt className="label text-xs text-ink-soft">Earned</dt>
            <dd className="pixel num text-4xl">{formatUsdc(earned)}<span className="label ml-1 text-[0.55em] tracking-wider">USDC</span></dd>
          </div>
          <div>
            <dt className="label text-xs text-ink-soft">In wallet</dt>
            <dd className="pixel num text-4xl">{formatUsdc(usdcBaseUnits)}<span className="label ml-1 text-[0.55em] tracking-wider">USDC</span></dd>
          </div>
        </dl>
      </header>

      {usdcOptedIn === false && <UsdcStrip onEnable={enableUsdc} />}

      <Uploader />

      <section className="mt-14" aria-label="Your uploads">
        <h2 className="whisper text-2xl text-ink-soft">memories you've sent</h2>
        {contributions.length === 0 ? (
          <div className="mt-4 grid min-h-40 place-items-center rounded-2xl border-2 border-dashed border-ink/30 bg-cloud/40 p-8 text-center">
            <p className="pixel text-3xl text-ink-soft">your first page will float here</p>
          </div>
        ) : (
          <ul className="mt-5 grid gap-6 md:grid-cols-2">
            <AnimatePresence initial={false}>
              {contributions.map((c, i) => (
                <PageMemory key={c.id} c={c} i={i} />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>
    </div>
  );
}

function UsdcStrip({ onEnable }: { onEnable: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <motion.div
      initial={{ y: -8 }}
      animate={{ y: 0 }}
      className="rpg mt-8 flex w-full cursor-default flex-wrap items-center justify-between gap-4 !normal-case !tracking-normal hover:!translate-y-0"
    >
      <span className="flex items-center gap-3">
        <Sparkle className="size-5 text-dream" twinkle={false} />
        <span className="font-sans text-lg font-bold">One tap so your wallet can receive USDC.</span>
      </span>
      <Rpg
        tone="dream"
        busy={busy}
        onClick={async () => {
          setBusy(true);
          if (await onEnable()) toast('USDC payouts are on.');
          setBusy(false);
        }}
      >
        Turn on USDC
      </Rpg>
    </motion.div>
  );
}

// ── The door in the clouds ─────────────────────────────────────────
function Uploader() {
  const { uploadPage } = useSlambookAuth();
  const toast = useToast();
  const reduce = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<ContributionType>('marginalia');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const choose = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast("That isn't a photo.", 'alert');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const reset = () => {
    setFile(null);
    setPreview(null);
    setTitle('');
    setAuthor('');
    setDetails(false);
    if (input.current) input.current.value = '';
  };

  const send = async () => {
    if (!file) return;
    setBusy(true);
    const created = await uploadPage({ type, file, title: title.trim() || undefined, author: author.trim() || undefined });
    setBusy(false);
    if (created) {
      const quoted = formatUsdc(created.quoteBaseUnits);
      if (created.status === 'Paid') toast(`Paid ${formatUsdc(created.rewardBaseUnits)} USDC. The receipt is on the chain.`);
      else if (created.status === 'Rejected') toast(created.rejectReason ?? 'Nothing to pay for on this page.', 'alert');
      else if (created.status === 'Approved' || created.status === 'Paying') toast(`Approved: ${formatUsdc(created.quoteBaseUnits)} USDC is on its way. The receipt appears in a few seconds.`);
      else if (created.status === 'PayoutFailed') toast('Approved, but the payout failed. It will be retried.', 'alert');
      else if (created.status === 'Scoring') toast("We couldn't measure this photo. A reviewer will look at it, or try a sharper, brighter shot.", 'alert');
      else if (created.quoteBaseUnits && Number(created.quoteBaseUnits) > 0) toast(`Measured. You're quoted ${quoted} USDC; a person checks this one first.`);
      else toast('Measured. A person checks this one first.');
      reset();
    }
  };

  return (
    <section className="mt-8 grid items-stretch gap-6 lg:grid-cols-[1.4fr_1fr]" aria-label="Upload a page">
      <motion.label
        htmlFor="page-photo"
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files?.[0]); }}
        animate={{ scale: drag ? 1.02 : 1 }}
        whileHover={reduce ? undefined : { scale: 1.01 }}
        transition={{ type: 'spring', stiffness: 220, damping: 20 }}
        className="group relative isolate flex min-h-[24rem] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-t-[12rem] rounded-b-2xl border-[3px] border-ink bg-[radial-gradient(ellipse_at_50%_35%,#ffffff,#e8e6fb_55%,#cfc3f2)] p-8 text-center shadow-[inset_0_0_0_4px_#fbfbff,0_0_60px_-10px_rgb(255_255_255/0.9),0_30px_60px_-30px_rgb(42_39_102/0.6)]"
      >
        <input ref={input} id="page-photo" type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
        {/* light spilling through the door */}
        <motion.span
          className="absolute inset-x-10 top-10 bottom-0 -z-10 rounded-t-full bg-[radial-gradient(ellipse_at_50%_20%,rgb(255_255_255/0.95),transparent_70%)]"
          animate={reduce ? undefined : { opacity: drag ? 1 : [0.55, 0.9, 0.55] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
          aria-hidden
        />
        {preview ? (
          <>
            <motion.img
              src={preview}
              alt="Your page"
              initial={{ scale: 0.9, rotate: -4 }}
              animate={{ scale: 1, rotate: busy ? [-3, 3, -3] : -2 }}
              transition={busy ? { duration: 3, repeat: Infinity, ease: 'easeInOut' } : { type: 'spring', stiffness: 200, damping: 16 }}
              className="memory max-h-56 w-auto object-contain"
            />
            <p className="pixel mt-5 text-3xl">{busy ? 'sending it up…' : 'ready.'}</p>
            <p className="mt-1 max-w-full truncate text-sm text-ink-soft">{file?.name}</p>
          </>
        ) : (
          <>
            <Sparkle className="absolute top-14 left-[22%] size-5 text-dream" delay={0.2} />
            <Sparkle className="absolute top-24 right-[20%] size-4 text-cloud" delay={1.1} />
            <Sparkle className="absolute bottom-20 left-[18%] size-3 text-ink-soft" delay={0.7} />
            <p className="pixel text-[clamp(2.6rem,6vw,4.5rem)] transition-transform duration-500 group-hover:-translate-y-1">upload a page</p>
            <p className="whisper mt-1 text-2xl text-ink-soft">{drag ? 'let it go…' : 'open the door'}</p>
            <p className="label mt-4 text-xs text-ink-soft">tap to take a photo · or drop one here</p>
          </>
        )}
      </motion.label>

      <div className="flex flex-col gap-4">
        <fieldset>
          <legend className="label mb-2 text-xs text-ink-soft">What's on it?</legend>
          <div className="grid gap-2">
            {TYPES.map((t) => {
              const on = type === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setType(t.id)}
                  className={`relative flex items-center justify-between rounded-xl px-4 py-3 text-left transition-colors ${on ? 'text-cloud' : 'bg-cloud/60 hover:bg-cloud'}`}
                >
                  {on && <motion.span layoutId="type-pill" className="absolute inset-0 -z-0 rounded-xl bg-ink" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
                  <span className="pixel relative text-2xl">{t.label}</span>
                  <span className="label num relative text-xs opacity-80">{t.hint}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <AnimatePresence initial={false}>
          {details ? (
            <motion.div key="d" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="grid gap-2 overflow-hidden p-1">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Book title" maxLength={300} className="field" />
              <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Author" maxLength={200} className="field" />
            </motion.div>
          ) : (
            <motion.button key="b" type="button" onClick={() => setDetails(true)} className="label flex items-center gap-2 self-start text-xs hover:underline">
              <Plus className="size-4" strokeWidth={2.5} /> add the book's title (optional)
            </motion.button>
          )}
        </AnimatePresence>

        <div className="mt-auto grid gap-2">
          <Rpg tone="dream" className="w-full justify-center py-5 text-2xl" disabled={!file} busy={busy} onClick={send}>
            Send for scoring
          </Rpg>
          {file && !busy && (
            <button type="button" onClick={reset} className="label flex items-center gap-2 self-start text-xs hover:underline">
              <RotateCcw className="size-4" strokeWidth={2.5} /> pick another photo
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// ── One upload, as a floating polaroid memory ────────────────────────
function PageMemory({ c, i }: { c: SlambookContribution; i: number }) {
  const { fetchImage } = useSlambookAuth();
  const [thumb, setThumb] = useState<string | null>(null);

  useEffect(() => {
    let url: string | null = null;
    let live = true;
    fetchImage(c.id).then((u) => {
      url = u;
      if (live) setThumb(u);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [c.id, fetchImage]);

  const typeLabel = TYPES.find((t) => t.id === c.type)?.label ?? c.type;
  const showScore = c.score !== null && c.status !== 'Scoring' && c.status !== 'Rejected';
  const tilt = [-1.6, 1.2, -0.8, 1.8][i % 4];

  return (
    <motion.li
      layout
      initial={{ y: 24, rotate: tilt * 2 }}
      animate={{ y: 0, rotate: tilt }}
      whileHover={{ rotate: 0, y: -4 }}
      transition={{ type: 'spring', stiffness: 200, damping: 20 }}
      className={`memory grid grid-cols-[5.5rem_1fr] gap-4 sm:grid-cols-[7rem_1fr] ${c.status === 'Rejected' ? 'opacity-75 saturate-50' : ''}`}
    >
      <div className="relative aspect-[3/4] overflow-hidden rounded-[3px] bg-haze">
        {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <div className="size-full bg-[linear-gradient(180deg,#dde8fa,#ece6fb)]" />}
        {c.status === 'Scoring' && (
          <span className="absolute inset-0 grid place-items-center bg-cloud/50 backdrop-blur-[1px]">
            <Eye className="w-14" />
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2 py-1">
        <div>
          <h3 className="title line-clamp-2 text-xl sm:text-2xl">{c.title}</h3>
          <p className="label text-[0.65rem] text-ink-soft">{typeLabel} · {new Date(c.submittedAt).toLocaleDateString()}</p>
        </div>
        <StatusTrack status={c.status} />
        {c.status === 'Rejected' && c.rejectReason && <p className="text-sm">{c.rejectReason}</p>}
        {c.status === 'In Review' && c.policyReasons && c.policyReasons.length > 0 && (
          <p className="text-sm text-ink-soft">A person checks this one: {reasonText(c.policyReasons)}.</p>
        )}

        <div className="mt-auto flex flex-wrap items-end justify-between gap-3">
          {showScore ? (
            <motion.div initial={{ filter: 'blur(8px)' }} animate={{ filter: 'blur(0px)' }} transition={{ duration: 1 }}>
              <p className="pixel num text-5xl leading-none">{c.score}<span className="text-lg">/100</span></p>
              <p className="label text-[0.65rem] text-ink-soft">{c.finalScore === null ? 'measured' : 'final score'}</p>
            </motion.div>
          ) : (
            <p className="whisper text-lg text-ink-soft">{c.status === 'Scoring' ? "couldn't be measured yet. a reviewer will look." : ''}</p>
          )}
          {c.status === 'Paid' && c.payoutTxId ? (
            <a href={ALGORAND.explorerTxUrl(c.payoutTxId)} target="_blank" rel="noreferrer" className="group flex items-end gap-1" aria-label="View on-chain receipt">
              <PaidSeal>paid {formatUsdc(c.rewardBaseUnits)}<span className="label ml-1 text-[0.55em] tracking-wider">USDC</span></PaidSeal>
              <ArrowUpRight className="size-5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={2.5} />
            </a>
          ) : c.rewardBaseUnits && Number(c.rewardBaseUnits) > 0 ? (
            <p className="label num text-sm">{formatUsdc(c.rewardBaseUnits)} USDC</p>
          ) : c.status === 'In Review' && c.quoteBaseUnits && Number(c.quoteBaseUnits) > 0 ? (
            <p className="label num text-sm">quoted {formatUsdc(c.quoteBaseUnits)} USDC</p>
          ) : null}
        </div>
      </div>
    </motion.li>
  );
}
