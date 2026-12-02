import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, ChevronDown, LogOut, Minus, Plus, RefreshCw, ZoomIn, ZoomOut } from 'lucide-react';
import { Rpg, useToast } from '../components/ui';
import { DreamIn, Eye, Sparkle } from '../components/dream';
import { ALGORAND, formatUsdc, shortAddress } from '../config/algorand';
import { reasonText } from '../lib/payoutReasons';
import { DIMENSION_LABELS, type ContributionStatus, type ContributionType, type Dimension, type DimensionScores } from '../types/slambook';

const TOKEN_KEY = 'slambook_admin_token';
const TYPE_LABEL: Record<ContributionType, string> = { pages: 'Whole page', marginalia: 'Margin notes', memory: 'Inscription' };

interface AdminRow {
  id: string;
  walletAddress: string;
  title: string;
  author: string;
  type: ContributionType;
  status: ContributionStatus;
  aiScore: number | null;
  finalScore: number | null;
  meaningAdjust?: number | null;
  quoteBaseUnits?: string | null;
  policyDecision?: string | null;
  policyReasons?: string[] | null;
  aiScoring: {
    model?: string;
    dimensions?: DimensionScores;
    features?: Measured;
    flags?: string[];
    duplicateOf?: string | null;
  } | null;
  scoringError: string | null;
  rewardBaseUnits: string | null;
  payoutTxId: string | null;
  payoutError: string | null;
  payoutStartedAt?: string | null;
  rejectReason: string | null;
  submittedAt: string;
}
interface AdminData {
  contributions: AdminRow[];
  counts: Partial<Record<ContributionStatus, number>>;
  reward: { usdcPerPoint: number; multipliers: Record<ContributionType, number> };
  treasury: (TreasuryInfo & { address: string; network: string }) | null;
}

const TABS: { status: ContributionStatus; label: string }[] = [
  { status: 'In Review', label: 'To review' },
  { status: 'Scoring', label: 'Scoring' },
  { status: 'PayoutFailed', label: 'Payout failed' },
  { status: 'Paid', label: 'Paid' },
  { status: 'Rejected', label: 'Rejected' },
];

const FLAG_TEXT: Record<string, string> = {
  no_handwriting: 'No handwriting found',
  printed_only: 'Printed text only',
  possible_duplicate: 'Looks like a duplicate',
  poor_photo: 'Blurry or dark photo',
  low_confidence: 'Measurement unsure',
};

/** What the classifier measured (server/services/vision/features.ts). */
interface Measured {
  handInk: number;
  marginInk: number;
  colourFamilies: number;
  underlines: number;
  faintInk: number;
  yellowing: number;
  printRegularity: number;
  photoQuality: number;
}

/** Treasury state and payout parameters from server/services/payoutFlow.ts treasurySummary(). */
interface TreasuryInfo {
  balanceBaseUnits: number | null;
  reservedBaseUnits: number;
  availableBaseUnits: number | null;
  health: number | null;
  autoTodayBaseUnits: number;
  autoTodayPages: number;
  policy: {
    autoEnabled: boolean; autoMinScore: number; autoMaxBaseUnits: number; floorBaseUnits: number; floatBaseUnits: number;
    targetBaseUnits: number; maxSharePerPage: number; globalDailyMaxBaseUnits: number; walletDailyMaxBaseUnits: number; walletDailyMaxPages: number;
  };
}

/** Same rule as server/services/pricing.ts quotePage, so the preview matches what will be paid. */
function previewQuote(nominal: number, t: TreasuryInfo | null | undefined): number {
  if (!t || t.availableBaseUnits === null || t.health === null) return nominal;
  const cap = Math.floor(t.availableBaseUnits * t.policy.maxSharePerPage);
  if (cap <= 0) return 0;
  const scaled = Math.floor(nominal * t.health);
  return Math.min(cap, Math.max(scaled, Math.min(t.policy.floorBaseUnits, cap)));
}

const MEANING_RANGE = 20;
const clampScore = (n: number) => Math.max(0, Math.min(100, n));
const pct = (v: number) => `${(v * 100).toFixed(v < 0.01 ? 2 : 1)}%`;

function useAdminApi(token: string | null, onExpired: () => void) {
  return useCallback(
    async (path: string, init?: RequestInit) => {
      const res = await fetch(`/api/admin${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
      });
      if (res.status === 401) onExpired();
      const body = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
      return { ok: res.ok, status: res.status, body };
    },
    [token, onExpired],
  );
}

export default function AdminPage() {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
  const signOut = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
  }, []);
  if (!token) return <AdminLogin onToken={(t) => { sessionStorage.setItem(TOKEN_KEY, t); setToken(t); }} />;
  return <ReviewDesk token={token} onSignOut={signOut} />;
}

function AdminLogin({ onToken }: { onToken: (t: string) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <form
        className="cloudpane w-full max-w-md p-7"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const res = await fetch('/api/admin/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
          const data = await res.json().catch(() => ({}));
          setBusy(false);
          if (res.ok && data.token) onToken(data.token);
          else setError(data.error || 'Wrong password');
        }}
      >
        <h1 className="pixel text-6xl">review desk</h1>
        <p className="whisper text-2xl text-ink-soft">only the keeper may enter.</p>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Admin password"
          className="field mt-6"
        />
        {error && <p className="mt-2 text-sm font-bold text-dream-deep">{error}</p>}
        <Rpg tone="dream" className="mt-4 w-full justify-center" busy={busy} disabled={!password}>Open the desk</Rpg>
      </form>
    </div>
  );
}

function ReviewDesk({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const api = useAdminApi(token, onSignOut);
  const toast = useToast();
  const [data, setData] = useState<AdminData | null>(null);
  const [tab, setTab] = useState<ContributionStatus>('In Review');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api('/contributions');
    if (r.ok) setData(r.body as AdminData);
  }, [api]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 10_000);
    return () => clearInterval(t);
  }, [load]);

  const rows = useMemo(() => (data?.contributions ?? []).filter((c) => c.status === tab || (tab === 'Paid' && (c.status === 'Paying' || c.status === 'Approved'))), [data, tab]);
  const selected = rows.find((r) => r.id === selectedId) ?? rows[0] ?? null;

  const move = useCallback(
    (dir: 1 | -1) => {
      if (!rows.length) return;
      const i = Math.max(0, rows.findIndex((r) => r.id === selected?.id));
      setSelectedId(rows[(i + dir + rows.length) % rows.length].id);
    },
    [rows, selected],
  );

  return (
    <div className="mx-auto max-w-[90rem] px-4 pt-8 pb-16 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <DreamIn>
          <h1 className="pixel text-[clamp(2.8rem,6vw,5rem)]">review desk</h1>
          <p className="whisper text-2xl text-ink-soft">pages waiting to be remembered</p>
        </DreamIn>
        <div className="flex items-center gap-4 pb-1">
          {data?.treasury ? (
            <TreasuryPanel t={data.treasury} />
          ) : (
            <span className="label rounded-md bg-peach px-2 py-1 text-xs">No treasury set: payouts will fail</span>
          )}
          <button onClick={() => void load()} className="label flex items-center gap-1 text-xs hover:underline"><RefreshCw className="size-4" strokeWidth={3} /> Refresh</button>
          <button onClick={onSignOut} className="label flex items-center gap-1 text-xs hover:underline"><LogOut className="size-4" strokeWidth={3} /> Sign out</button>
        </div>
      </header>

      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Queues">
        {TABS.map((t) => {
          const n = (data?.counts[t.status] ?? 0) + (t.status === 'Paid' ? (data?.counts.Paying ?? 0) + (data?.counts.Approved ?? 0) : 0);
          const on = tab === t.status;
          return (
            <button
              key={t.status}
              onClick={() => { setTab(t.status); setSelectedId(null); }}
              aria-pressed={on}
              className={`group relative flex items-center gap-2 rounded-[10px] border-[3px] px-3.5 py-2 transition-colors ${on ? 'border-ink bg-cloud shadow-[inset_0_0_0_2px_#fbfbff,inset_0_0_0_4px_rgb(42_39_102/0.14)]' : 'border-transparent bg-cloud/50 hover:bg-cloud/80'}`}
            >
              <span className={`h-3 w-2.5 bg-ink [clip-path:polygon(0_0,100%_50%,0_100%)] ${on ? 'animate-blink' : 'opacity-0 group-hover:opacity-60'}`} aria-hidden />
              <span className="label relative text-xs">{t.label}</span>
              <span className={`label num relative rounded-full px-1.5 text-[0.7rem] ${on ? 'bg-ink text-cloud' : 'bg-ink/80 text-cloud'}`}>{n}</span>
            </button>
          );
        })}
      </nav>

      {!data ? (
        <div className="cloudpane mt-6 h-96 animate-pulse" />
      ) : rows.length === 0 ? (
        <div className="cloudpane mt-6 grid min-h-72 place-items-center">
          <p className="pixel text-4xl text-ink-soft">{tab === 'In Review' ? 'queue clear. sweet dreams.' : 'nothing here.'}</p>
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[17rem_1fr]">
          <ol className="grid max-h-[75vh] content-start gap-2 overflow-y-auto p-1">
            {rows.map((r) => {
              const on = r.id === selected?.id;
              return (
                <li key={r.id}>
                  <button
                    onClick={() => setSelectedId(r.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors ${on ? 'bg-ink text-cloud' : 'bg-cloud/80 hover:bg-cloud'}`}
                  >
                    <span className="min-w-0">
                      <span className="title block truncate text-base">{r.title}</span>
                      <span className="text-sm opacity-75">{TYPE_LABEL[r.type]} · {shortAddress(r.walletAddress)}</span>
                    </span>
                    <span className="pixel num text-3xl">{r.finalScore ?? r.aiScore ?? '–'}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {selected && (
            <Review key={selected.id} row={selected} data={data} api={api} onDone={async (msg, tone) => { toast(msg, tone); await load(); move(1); }} onMove={move} />
          )}
        </div>
      )}
    </div>
  );
}

type Api = ReturnType<typeof useAdminApi>;

function Review({ row, data, api, onDone, onMove }: { row: AdminRow; data: AdminData; api: Api; onDone: (msg: string, tone?: 'ink' | 'alert') => Promise<void>; onMove: (d: 1 | -1) => void }) {
  // score = the measured (visual) score, which the reviewer may correct;
  // meaning = what the photo can't show; final = both together.
  const [score, setScore] = useState<number>(row.aiScore ?? 50);
  const [meaning, setMeaning] = useState<number>(row.meaningAdjust ?? 0);
  const final = clampScore(score + meaning);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [img, setImg] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const reasonRef = useRef<HTMLInputElement>(null);
  const reviewable = row.status === 'In Review';

  const perPoint = data.reward.usdcPerPoint;
  const multiplier = data.reward.multipliers[row.type] ?? 1;
  const nominal = Math.floor(final * Math.round(perPoint * 1e6) * Math.round(multiplier * 1e4) / 1e4);
  const pays = previewQuote(nominal, data.treasury);

  useEffect(() => {
    let url: string | null = null;
    fetch(`/api/admin/contributions/${encodeURIComponent(row.id)}/image`, { headers: { Authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY)}` } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b) { url = URL.createObjectURL(b); setImg(url); } });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [row.id, api]);

  const act = useCallback(
    async (kind: 'approve' | 'reject' | 'rescore' | 'retry', reasonOverride?: string) => {
      setBusy(kind);
      const path = kind === 'retry' ? 'retry-payout' : kind;
      const body = kind === 'approve' ? { visualScore: score, meaningAdjust: meaning } : kind === 'reject' ? { reason: (reasonOverride ?? reason).trim() } : undefined;
      const r = await api(`/contributions/${row.id}/${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      setBusy(null);
      const b = r.body as { error?: string; amountBaseUnits?: string; paid?: boolean; decision?: string | null; score?: number } | null;
      if (kind === 'approve' || kind === 'retry') {
        if (r.ok) await onDone(`Paid ${formatUsdc(b?.amountBaseUnits)} USDC via x402`);
        else await onDone(`Payout failed: ${b?.error ?? r.status}`, 'alert');
      } else if (kind === 'reject') {
        await onDone(r.ok ? 'Rejected' : b?.error ?? 'Could not reject', r.ok ? 'ink' : 'alert');
      } else {
        const outcome = b?.decision === 'auto' ? 'approved automatically, paying now' : b?.decision === 'deny' ? 'nothing to pay for' : 'held for review';
        await onDone(r.ok ? `Measured again: ${b?.score ?? '–'}/100, ${outcome}` : b?.error ?? 'Could not measure this photo', r.ok ? 'ink' : 'alert');
      }
    },
    [api, row.id, score, meaning, reason, onDone],
  );

  // Keyboard: A approve · R reject · ↑/↓ score · [/] meaning · ←/→ next item
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || busy) return;
      if (e.key === 'ArrowRight') onMove(1);
      else if (e.key === 'ArrowLeft') onMove(-1);
      if (!reviewable) return;
      if (e.key === 'a' || e.key === 'A') void act('approve');
      else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); setRejecting(true); setTimeout(() => reasonRef.current?.focus(), 0); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setScore((s) => Math.min(100, s + (e.shiftKey ? 5 : 1))); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setScore((s) => Math.max(0, s - (e.shiftKey ? 5 : 1))); }
      else if (e.key === ']' || e.key === '}') setMeaning((m) => Math.min(MEANING_RANGE, m + (e.shiftKey ? 5 : 1)));
      else if (e.key === '[' || e.key === '{') setMeaning((m) => Math.max(-MEANING_RANGE, m - (e.shiftKey ? 5 : 1)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, busy, onMove, reviewable]);

  const dims = row.aiScoring?.dimensions ?? {};
  const flags = row.aiScoring?.flags ?? [];
  const delta = row.aiScore === null ? 0 : score - row.aiScore;

  return (
    <motion.article initial={{ x: 16 }} animate={{ x: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 30 }} className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_25rem]">
      {/* The page itself, sized to its content and kept in view while reviewing */}
      <div className="memory relative self-start xl:sticky xl:top-24">
        <div className="relative overflow-hidden rounded-[3px] bg-haze">
          {img ? (
            <motion.img
              src={img}
              alt={`Upload ${row.title}`}
              onClick={() => setZoom((z) => !z)}
              animate={{ scale: zoom ? 2 : 1 }}
              transition={{ type: 'spring', stiffness: 200, damping: 28 }}
              className={`mx-auto max-h-[72vh] w-auto object-contain ${zoom ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
            />
          ) : (
            <div className="grid min-h-[22rem] place-items-center"><Eye className="w-16" /></div>
          )}
          <button onClick={() => setZoom((z) => !z)} className="label absolute top-3 right-3 flex items-center gap-1 rounded-full bg-cloud/90 px-2.5 py-1 text-[0.7rem] shadow">
            {zoom ? <ZoomOut className="size-3.5" strokeWidth={2.5} /> : <ZoomIn className="size-3.5" strokeWidth={2.5} />} {zoom ? 'fit' : 'zoom'}
          </button>
        </div>
        <p className="whisper mt-2 px-1 text-lg text-ink-soft">{row.author}</p>
      </div>

      {/* The verdict column */}
      <div className="flex flex-col gap-4">
        <div className="cloudpane p-5">
          <h2 className="title text-3xl">{row.title}</h2>
          <p className="label mt-1 text-[0.68rem] text-ink-soft">{TYPE_LABEL[row.type]} · ×{multiplier} · {shortAddress(row.walletAddress)}</p>
        </div>

        {reviewable ? (
          <div className="cloudpane p-5">
            <div className="flex items-end justify-between">
              <p className="label text-xs">measured score <span className="text-ink-soft">(classifier said {row.aiScore ?? '–'})</span></p>
              {delta !== 0 && <span className="label num rounded-full bg-ink px-2 py-0.5 text-[0.7rem] text-cloud">{delta > 0 ? '+' : ''}{delta}</span>}
            </div>
            {flags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {flags.map((f) => (
                  <span key={f} className="label inline-flex items-center gap-1 rounded-full bg-peach px-2 py-0.5 text-[0.68rem]"><Sparkle className="size-3" twinkle={false} />{FLAG_TEXT[f] ?? f}</span>
                ))}
              </div>
            )}
            {row.policyReasons && row.policyReasons.length > 0 && (
              <p className="mt-2 text-xs leading-snug text-ink-soft">
                Held for review: {reasonText(row.policyReasons)}.
                {row.quoteBaseUnits && Number(row.quoteBaseUnits) > 0 ? ` Quoted ${formatUsdc(row.quoteBaseUnits)} USDC at upload; approving re-prices against the treasury now.` : ''}
              </p>
            )}
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex gap-1">
                <Step onClick={() => setScore((s) => Math.max(0, s - 5))} label="−5"><Minus className="size-3.5" strokeWidth={3} />5</Step>
                <Step onClick={() => setScore((s) => Math.max(0, s - 1))} label="−1"><Minus className="size-3.5" strokeWidth={3} />1</Step>
              </div>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={score} initial={{ y: -12, filter: 'blur(6px)' }} animate={{ y: 0, filter: 'blur(0px)' }} exit={{ y: 12, opacity: 0, filter: 'blur(6px)' }} transition={{ duration: 0.18 }} className="pixel num text-7xl">
                  {score}
                </motion.span>
              </AnimatePresence>
              <div className="flex gap-1">
                <Step onClick={() => setScore((s) => Math.min(100, s + 1))} label="+1"><Plus className="size-3.5" strokeWidth={3} />1</Step>
                <Step onClick={() => setScore((s) => Math.min(100, s + 5))} label="+5"><Plus className="size-3.5" strokeWidth={3} />5</Step>
              </div>
            </div>
            <input type="range" min={0} max={100} value={score} onChange={(e) => setScore(Number(e.target.value))} aria-label="Measured score" className="mt-3 w-full accent-[var(--color-dream)]" />

            {/* Meaning: what pixels can't show. The reviewer reads the page and adds or removes up to 20. */}
            <div className="mt-4 rounded-xl border-2 border-dashed border-ink/25 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="label text-xs">meaning</p>
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span key={meaning} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} transition={{ duration: 0.15 }} className={`pixel num text-3xl ${meaning > 0 ? 'text-dream-deep' : ''}`}>
                    {meaning > 0 ? '+' : ''}{meaning}
                  </motion.span>
                </AnimatePresence>
              </div>
              <p className="text-xs leading-snug text-ink-soft">Does it talk back to the book, have an idea, sound like a person, name real things?</p>
              <div className="mt-2 flex items-center gap-2">
                <Step onClick={() => setMeaning((m) => Math.max(-MEANING_RANGE, m - 5))} label="meaning −5"><Minus className="size-3.5" strokeWidth={3} />5</Step>
                <input type="range" min={-MEANING_RANGE} max={MEANING_RANGE} value={meaning} onChange={(e) => setMeaning(Number(e.target.value))} aria-label="Meaning adjustment" className="flex-1 accent-[var(--color-ink)]" />
                <Step onClick={() => setMeaning((m) => Math.min(MEANING_RANGE, m + 5))} label="meaning +5"><Plus className="size-3.5" strokeWidth={3} />5</Step>
              </div>
            </div>

            <p className="pixel num mt-3 flex items-baseline justify-between rounded-xl bg-haze px-3 py-2 text-3xl">
              <span>final {final}</span>
              <span>pays {formatUsdc(pays)}<span className="label ml-1 text-[0.55em] tracking-wider">USDC</span></span>
            </p>

            <Rpg tone="dream" className="mt-3 w-full justify-center py-4 text-2xl" busy={busy === 'approve'} disabled={!!busy} onClick={() => act('approve')}>
              Approve &amp; pay
            </Rpg>
            <AnimatePresence initial={false}>
              {rejecting ? (
                <motion.form key="rj" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mt-2 grid gap-2 overflow-hidden p-1" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) void act('reject'); }}>
                  <input ref={reasonRef} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? The uploader sees this." maxLength={500} className="field" />
                  <div className="flex gap-2">
                    <Rpg className="flex-1 justify-center" disabled={!reason.trim() || !!busy} busy={busy === 'reject'}>Reject</Rpg>
                    <button type="button" onClick={() => setRejecting(false)} className="label px-3 text-xs hover:underline">cancel</button>
                  </div>
                </motion.form>
              ) : (
                <div className="mt-2 flex gap-2">
                  <Rpg tone="quiet" className="flex-1 justify-center" disabled={!!busy} onClick={() => setRejecting(true)}>Reject</Rpg>
                  <Rpg tone="quiet" className="flex-1 justify-center" disabled={!!busy} busy={busy === 'rescore'} onClick={() => act('rescore')}>Re-score</Rpg>
                </div>
              )}
            </AnimatePresence>
            <p className="mt-3 text-sm text-ink-soft"><kbd className="label">A</kbd> approve · <kbd className="label">R</kbd> reject · <kbd className="label">↑↓</kbd> score · <kbd className="label">[ ]</kbd> meaning (⇧ ±5) · <kbd className="label">←→</kbd> next</p>
          </div>
        ) : (
          <StatusPanel row={row} busy={busy} onRetry={() => act('retry')} onRescore={() => act('rescore')} onReject={(why) => act('reject', why)} />
        )}

        <Dimensions dims={dims} />

        {row.aiScoring?.features && (
          <details className="cloudpane p-5">
            <summary className="label flex cursor-pointer items-center gap-2 text-xs"><ChevronDown className="size-4 transition-transform [details:not([open])_&]:-rotate-90" strokeWidth={2.5} />what was measured</summary>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {([
                ['hand ink', pct(row.aiScoring.features.handInk)],
                ['ink in margins', pct(row.aiScoring.features.marginInk)],
                ['pen colours', row.aiScoring.features.colourFamilies],
                ['underlines', row.aiScoring.features.underlines],
                ['pencil-like marks', pct(row.aiScoring.features.faintInk)],
                ['paper warmth', pct(row.aiScoring.features.yellowing)],
                ['print rhythm', pct(row.aiScoring.features.printRegularity)],
                ['photo quality', pct(row.aiScoring.features.photoQuality)],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2 border-b border-dotted border-ink/20 pb-1">
                  <dt className="text-ink-soft">{k}</dt><dd className="num font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            {row.aiScoring.model && <p className="mt-3 text-xs text-ink-soft">{row.aiScoring.model}</p>}
          </details>
        )}
      </div>
    </motion.article>
  );
}

function TreasuryPanel({ t }: { t: TreasuryInfo & { address: string } }) {
  const u = (n: number | null) => (n === null ? '–' : formatUsdc(String(n)));
  return (
    <div className="cloudpane flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 text-xs">
      <a className="label flex items-center gap-1 hover:underline" href={ALGORAND.explorerAccountUrl(t.address)} target="_blank" rel="noreferrer">
        Treasury {shortAddress(t.address)} <ArrowUpRight className="size-4" strokeWidth={3} />
      </a>
      <span><b className="num">{u(t.balanceBaseUnits)}</b> USDC held</span>
      <span><b className="num">{u(t.availableBaseUnits)}</b> available</span>
      <span>health <b className="num">{t.health === null ? '–' : `${t.health.toFixed(2)}×`}</b></span>
      <span>auto today <b className="num">{u(t.autoTodayBaseUnits)}</b> / {u(t.policy.globalDailyMaxBaseUnits)}</span>
      <span className={`label rounded-full px-2 py-0.5 ${t.policy.autoEnabled ? 'bg-mint' : 'bg-peach'}`}>auto-pay {t.policy.autoEnabled ? 'on' : 'off'}</span>
    </div>
  );
}

function Step({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <button type="button" aria-label={`${label} points`} onClick={onClick} className="label flex h-9 items-center gap-0.5 rounded-lg border-2 border-ink/50 bg-cloud px-2 text-xs transition hover:border-ink hover:bg-ink hover:text-cloud active:scale-95">
      {children}
    </button>
  );
}

/** A payout that never started, or has sat in Paying for 5+ minutes, was likely cut off. */
const STUCK_MS = 5 * 60 * 1000;

function StatusPanel({ row, busy, onRetry, onRescore, onReject }: { row: AdminRow; busy: string | null; onRetry: () => void; onRescore: () => void; onReject: (reason: string) => void }) {
  const [why, setWhy] = useState('');
  const started = row.payoutStartedAt ? new Date(row.payoutStartedAt).getTime() : null;
  const stuck = (row.status === 'Approved' && started === null) || (row.status === 'Paying' && started !== null && Date.now() - started > STUCK_MS);
  const canReject = row.status === 'PayoutFailed' || (row.status === 'Approved' && started === null);
  return (
    <div className="cloudpane p-5">
      <p className="label text-xs text-ink-soft">status</p>
      <p className="pixel text-4xl">{row.status === 'PayoutFailed' ? 'payout failed' : row.status.toLowerCase()}</p>
      {row.status === 'Paid' && row.payoutTxId && (
        <a href={ALGORAND.explorerTxUrl(row.payoutTxId)} target="_blank" rel="noreferrer" className="label mt-2 flex items-center gap-1 text-xs hover:underline">
          {formatUsdc(row.rewardBaseUnits)} USDC · receipt <ArrowUpRight className="size-4" strokeWidth={2.5} />
        </a>
      )}
      {(row.status === 'PayoutFailed' || stuck) && (
        <>
          <p className="mt-2 text-sm break-words">
            {row.status === 'PayoutFailed' ? row.payoutError : row.status === 'Paying' ? 'The payout started but never finished.' : 'Approved, but the payout never started.'}
          </p>
          <p className="mt-1 text-xs text-ink-soft">Retrying re-prices against the treasury now. It never pays twice: a payout that already settled is found first.</p>
          <Rpg tone="dream" className="mt-3 w-full justify-center" busy={busy === 'retry'} disabled={!!busy} onClick={onRetry}>Retry payout</Rpg>
        </>
      )}
      {canReject && (
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (why.trim()) onReject(why); }}>
          <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why reject? The uploader sees this." maxLength={500} className="field min-w-0 flex-1 text-sm" />
          <Rpg tone="quiet" className="justify-center" disabled={!why.trim() || !!busy} busy={busy === 'reject'}>Reject</Rpg>
        </form>
      )}
      {row.status === 'Scoring' && (
        <>
          <p className="mt-2 text-sm">{row.scoringError ?? 'Not measured yet.'}</p>
          <Rpg className="mt-3 w-full justify-center" busy={busy === 'rescore'} onClick={onRescore}>Measure again</Rpg>
        </>
      )}
      {row.status === 'Rejected' && <p className="mt-2 text-sm">{row.rejectReason}</p>}
    </div>
  );
}

function Dimensions({ dims }: { dims: DimensionScores }) {
  const entries = (Object.keys(DIMENSION_LABELS) as Dimension[]).map((k) => [k, dims[k]] as const);
  if (!entries.some(([, v]) => v)) return null;
  return (
    <div className="cloudpane p-5">
      <p className="label text-xs text-ink-soft">measured marks</p>
      <ul className="mt-3 grid gap-3">
        {entries.map(([k, v], i) => (
          <li key={k} title={v?.reason ?? ''}>
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-bold">{DIMENSION_LABELS[k]}</span>
              <span className="pixel num text-xl">{v?.score ?? '–'}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-haze">
              <motion.div className="h-full rounded-full bg-ink" initial={{ width: 0 }} animate={{ width: `${(v?.score ?? 0) * 10}%` }} transition={{ duration: 0.9, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }} />
            </div>
            {v?.reason && <p className="mt-1 text-xs leading-snug text-ink-soft">{v.reason}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
