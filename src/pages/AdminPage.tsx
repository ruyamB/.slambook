import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, FileImage, LogOut, Minus, Plus, RefreshCw, ZoomIn, ZoomOut } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { Spinner } from '@/components/ui/spinner';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { StatusBadge } from '@/components/status';
import { ALGORAND, formatUsdc, shortAddress } from '@/config/algorand';
import { reasonText } from '@/lib/payoutReasons';
import { cn } from '@/lib/utils';
import { DIMENSION_LABELS, type ContributionStatus, type ContributionType, type Dimension, type DimensionScores } from '@/types/slambook';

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
  quoteExpiresAt?: string | null;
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

const QUEUES: { status: ContributionStatus; label: string }[] = [
  { status: 'In Review', label: 'To review' },
  { status: 'Scoring', label: 'Not measured' },
  { status: 'PayoutFailed', label: 'Payout failed' },
  { status: 'Paid', label: 'Paid' },
  { status: 'Rejected', label: 'Rejected' },
];

const FLAG_TEXT: Record<string, string> = {
  no_handwriting: 'No handwriting found',
  printed_only: 'Printed text only',
  not_a_page: 'Not a book page',
  possible_duplicate: 'Possible duplicate',
  poor_photo: 'Blurry or dark photo',
  low_confidence: 'Measurement unsure',
};

const MEANING_RANGE = 20;
const STUCK_MS = 5 * 60 * 1000;
const clampScore = (n: number) => Math.max(0, Math.min(100, n));
const pct = (v: number) => `${(v * 100).toFixed(v < 0.01 ? 2 : 1)}%`;

/**
 * Same rule as server/services/pricing.ts quotePage, so the preview matches what
 * approving will pay. The page's own reservation is added back first: the server
 * excludes it when it re-prices.
 */
function previewQuote(nominal: number, t: TreasuryInfo | null | undefined, ownReservation: number): number {
  if (!t || t.availableBaseUnits === null) return nominal;
  const available = t.availableBaseUnits + ownReservation;
  const health = Math.min(2, Math.max(0.25, available / t.policy.targetBaseUnits));
  const cap = Math.floor(available * t.policy.maxSharePerPage);
  if (cap <= 0) return 0;
  return Math.min(cap, Math.max(Math.floor(nominal * health), Math.min(t.policy.floorBaseUnits, cap)));
}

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
type Api = ReturnType<typeof useAdminApi>;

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
    <div className="flex min-h-[70vh] items-center justify-center bg-canvas px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Review desk</CardTitle>
          <CardDescription>Reviewers only.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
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
            <FieldGroup>
              <Field data-invalid={!!error || undefined}>
                <FieldLabel htmlFor="admin-password">Password</FieldLabel>
                <Input id="admin-password" type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error || undefined} />
                {error && <p className="text-sm text-destructive">{error}</p>}
              </Field>
              <Button type="submit" size="lg" disabled={!password || busy}>
                {busy && <Spinner data-icon="inline-start" />}
                Sign in
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function ReviewDesk({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const api = useAdminApi(token, onSignOut);
  const [data, setData] = useState<AdminData | null>(null);
  const [queue, setQueue] = useState<ContributionStatus>('In Review');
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

  const inQueue = useCallback((s: ContributionStatus) => s === queue || (queue === 'Paid' && (s === 'Paying' || s === 'Approved')), [queue]);
  const rows = useMemo(() => (data?.contributions ?? []).filter((c) => inQueue(c.status)), [data, inQueue]);
  const selected = rows.find((r) => r.id === selectedId) ?? rows[0] ?? null;
  const count = (s: ContributionStatus) => (data?.counts[s] ?? 0) + (s === 'Paid' ? (data?.counts.Paying ?? 0) + (data?.counts.Approved ?? 0) : 0);

  const move = useCallback(
    (dir: 1 | -1) => {
      if (!rows.length) return;
      const i = Math.max(0, rows.findIndex((r) => r.id === selected?.id));
      setSelectedId(rows[(i + dir + rows.length) % rows.length].id);
    },
    [rows, selected],
  );

  return (
    <div className="bg-canvas">
      <div className="mx-auto flex max-w-[88rem] flex-col gap-5 px-5 py-8 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Review desk</h1>
            <p className="mt-1 text-muted-foreground">Pages the rules held back. Approving pays immediately.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void load()}><RefreshCw data-icon="inline-start" />Refresh</Button>
            <Button variant="ghost" onClick={onSignOut}><LogOut data-icon="inline-start" />Sign out</Button>
          </div>
        </header>

        <TreasuryStrip t={data?.treasury ?? null} loading={!data} />

        <Tabs value={queue} onValueChange={(v) => { setQueue(v as ContributionStatus); setSelectedId(null); }}>
          <TabsList>
            {QUEUES.map((q) => (
              <TabsTrigger key={q.status} value={q.status} className="gap-2">
                {q.label}
                <span className="num rounded-full bg-muted px-1.5 text-xs text-muted-foreground">{count(q.status)}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {!data ? (
          <Skeleton className="h-[32rem] w-full" />
        ) : rows.length === 0 ? (
          <Card>
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><FileImage /></EmptyMedia>
                <EmptyTitle>{queue === 'In Review' ? 'Queue clear' : 'Nothing here'}</EmptyTitle>
                <EmptyDescription>{queue === 'In Review' ? 'Every page has been decided.' : 'No pages in this queue.'}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </Card>
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-[18rem_minmax(0,1fr)_24rem] lg:grid-cols-[16rem_minmax(0,1fr)]">
            <Card className="gap-0 overflow-hidden py-0 max-lg:max-h-72 lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)]">
              <ol className="flex flex-col overflow-y-auto">
                {rows.map((r) => {
                  const on = r.id === selected?.id;
                  return (
                    <li key={r.id} className="border-b last:border-b-0">
                      <button
                        onClick={() => setSelectedId(r.id)}
                        aria-current={on || undefined}
                        className={cn('flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted', on && 'bg-accent hover:bg-accent')}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{r.title}</span>
                          <span className="block text-xs text-muted-foreground">{TYPE_LABEL[r.type]}, <span className="font-mono">{shortAddress(r.walletAddress)}</span></span>
                        </span>
                        <span className="num text-lg font-semibold">{r.finalScore ?? r.aiScore ?? '–'}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </Card>
            {selected && (
              <Review
                key={selected.id}
                row={selected}
                data={data}
                api={api}
                onDone={async (msg, ok) => {
                  if (ok) toast.success(msg);
                  else toast.error(msg);
                  await load();
                  move(1);
                }}
                onMove={move}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function TreasuryStrip({ t, loading }: { t: (TreasuryInfo & { address: string }) | null; loading: boolean }) {
  if (loading) return <Skeleton className="h-20 w-full" />;
  if (!t) return <Card className="px-6 py-4 text-sm text-destructive">No treasury configured: payouts will fail.</Card>;
  const cells: { label: string; value: string; hint?: string }[] = [
    { label: 'Held', value: t.balanceBaseUnits === null ? '–' : `${formatUsdc(t.balanceBaseUnits)} USDC` },
    { label: 'Available', value: t.availableBaseUnits === null ? '–' : `${formatUsdc(t.availableBaseUnits)} USDC`, hint: `After ${formatUsdc(t.policy.floatBaseUnits)} float and ${formatUsdc(t.reservedBaseUnits)} reserved` },
    { label: 'Pricing', value: t.health === null ? '–' : `${t.health.toFixed(2)}×`, hint: `Quotes scale with the treasury; 1× at ${formatUsdc(t.policy.targetBaseUnits)} USDC available` },
    { label: 'Auto-paid today', value: `${formatUsdc(t.autoTodayBaseUnits)} / ${formatUsdc(t.policy.globalDailyMaxBaseUnits)}`, hint: `${t.autoTodayPages} pages in the last 24 hours` },
  ];
  return (
    <Card className="py-0">
      <div className="flex flex-wrap items-stretch">
        {cells.map((c) => (
          <Tooltip key={c.label}>
            <TooltipTrigger asChild>
              <div className="flex min-w-40 flex-1 flex-col gap-0.5 border-r px-5 py-4" tabIndex={c.hint ? 0 : undefined}>
                <span className="text-sm text-muted-foreground">{c.label}</span>
                <span className="figure text-lg font-semibold">{c.value}</span>
              </div>
            </TooltipTrigger>
            {c.hint && <TooltipContent>{c.hint}</TooltipContent>}
          </Tooltip>
        ))}
        <div className="flex items-center gap-3 px-5 py-4">
          <Badge variant="secondary" className={cn('gap-1.5', t.policy.autoEnabled ? 'bg-settled-soft text-settled' : 'bg-review-soft text-review')}>
            <span className="size-1.5 rounded-full bg-current" aria-hidden />Auto-pay {t.policy.autoEnabled ? 'on' : 'off'}
          </Badge>
          <Button variant="link" size="sm" className="px-0" asChild>
            <a href={ALGORAND.explorerAccountUrl(t.address)} target="_blank" rel="noreferrer"><span className="font-mono">{shortAddress(t.address)}</span><ExternalLink data-icon="inline-end" /></a>
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Review({ row, data, api, onDone, onMove }: { row: AdminRow; data: AdminData; api: Api; onDone: (msg: string, ok: boolean) => Promise<void>; onMove: (d: 1 | -1) => void }) {
  // score = the measured score, which the reviewer may correct; meaning = what the
  // photo can't show; final = both together.
  const [score, setScore] = useState<number>(row.aiScore ?? 50);
  const [meaning, setMeaning] = useState<number>(row.meaningAdjust ?? 0);
  const final = clampScore(score + meaning);
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [img, setImg] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const reviewable = row.status === 'In Review';

  const multiplier = data.reward.multipliers[row.type] ?? 1;
  const nominal = Math.floor(final * Math.round(data.reward.usdcPerPoint * 1e6) * Math.round(multiplier * 1e4) / 1e4);
  const ownReservation = row.quoteExpiresAt && new Date(row.quoteExpiresAt).getTime() > Date.now() ? Number(row.quoteBaseUnits ?? 0) : 0;
  const pays = previewQuote(nominal, data.treasury, ownReservation);

  useEffect(() => {
    let url: string | null = null;
    fetch(`/api/admin/contributions/${encodeURIComponent(row.id)}/image`, { headers: { Authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY)}` } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b) { url = URL.createObjectURL(b); setImg(url); } });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [row.id]);

  const act = useCallback(
    async (kind: 'approve' | 'reject' | 'rescore' | 'retry') => {
      setBusy(kind);
      const path = kind === 'retry' ? 'retry-payout' : kind;
      const body = kind === 'approve' ? { visualScore: score, meaningAdjust: meaning } : kind === 'reject' ? { reason: reason.trim() } : undefined;
      const r = await api(`/contributions/${row.id}/${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      setBusy(null);
      const b = r.body as { error?: string; amountBaseUnits?: string; decision?: string | null; score?: number } | null;
      if (kind === 'approve' || kind === 'retry') await onDone(r.ok ? `Paid ${formatUsdc(b?.amountBaseUnits)} USDC` : `Payout failed: ${b?.error ?? r.status}`, r.ok);
      else if (kind === 'reject') await onDone(r.ok ? 'Rejected' : b?.error ?? 'Could not reject', r.ok);
      else {
        const outcome = b?.decision === 'auto' ? 'approved, paying now' : b?.decision === 'deny' ? 'nothing to pay for' : 'held for review';
        await onDone(r.ok ? `Measured again: ${b?.score ?? '–'}/100, ${outcome}` : b?.error ?? 'Could not measure this photo', r.ok);
      }
    },
    [api, row.id, score, meaning, reason, onDone],
  );

  // Keyboard: A approve · ↑/↓ score · [ ] meaning · J/K next/previous.
  // Never with modifiers (Ctrl/Cmd+A must not pay), never on key repeat, and never
  // while a control that owns its own keys (slider, tabs, menus, fields) has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busy || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input,textarea,select,[contenteditable],[role=slider],[role=tab],[role=dialog],[role=menu],[role=menuitem]')) return;
      if (e.key === 'j' || e.key === 'J') onMove(1);
      else if (e.key === 'k' || e.key === 'K') onMove(-1);
      if (!reviewable) return;
      if (e.key === 'a' || e.key === 'A') void act('approve');
      else if (e.key === 'ArrowUp') { e.preventDefault(); setScore((s) => Math.min(100, s + (e.shiftKey ? 5 : 1))); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setScore((s) => Math.max(0, s - (e.shiftKey ? 5 : 1))); }
      else if (e.key === ']' || e.key === '}') setMeaning((m) => Math.min(MEANING_RANGE, m + (e.shiftKey ? 5 : 1)));
      else if (e.key === '[' || e.key === '{') setMeaning((m) => Math.max(-MEANING_RANGE, m - (e.shiftKey ? 5 : 1)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, busy, onMove, reviewable]);

  const flags = row.aiScoring?.flags ?? [];
  const started = row.payoutStartedAt ? new Date(row.payoutStartedAt).getTime() : null;
  const stuck = (row.status === 'Approved' && started === null) || (row.status === 'Paying' && started !== null && Date.now() - started > STUCK_MS);
  const canReject = reviewable || row.status === 'Scoring' || row.status === 'PayoutFailed' || (row.status === 'Approved' && started === null);

  return (
    <>
      {/* The page */}
      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{row.title}</p>
            <p className="text-xs text-muted-foreground">{TYPE_LABEL[row.type]} ×{multiplier}, <span className="font-mono">{shortAddress(row.walletAddress)}</span>, {new Date(row.submittedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={row.status} />
            <Button variant="outline" size="icon-sm" onClick={() => setZoom((z) => !z)} aria-label={zoom ? 'Fit page' : 'Zoom in'}>{zoom ? <ZoomOut /> : <ZoomIn />}</Button>
          </div>
        </div>
        <div className={cn('relative bg-canvas', zoom ? 'max-h-[78vh] overflow-auto' : 'flex justify-center')}>
          {img ? (
            <img
              src={img}
              alt={`Uploaded page: ${row.title}`}
              onClick={() => setZoom((z) => !z)}
              className={cn(zoom ? 'w-[200%] max-w-none cursor-zoom-out' : 'max-h-[72vh] w-auto cursor-zoom-in object-contain')}
            />
          ) : (
            <Skeleton className="m-6 h-[60vh] w-[45vh]" />
          )}
        </div>
      </Card>

      {/* The decision */}
      <div className="flex flex-col gap-5 lg:col-span-2 xl:col-span-1">
        {reviewable ? (
          <Card>
            <CardHeader>
              <CardTitle>Decision</CardTitle>
              <CardDescription>Measured {row.aiScore ?? '–'}/100{row.quoteBaseUnits && Number(row.quoteBaseUnits) > 0 ? `, quoted ${formatUsdc(row.quoteBaseUnits)} USDC` : ''}.</CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                {(flags.length > 0 || (row.policyReasons?.length ?? 0) > 0) && (
                  <div className="flex flex-col gap-2">
                    {flags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {flags.map((f) => <Badge key={f} variant="secondary" className="bg-review-soft text-review">{FLAG_TEXT[f] ?? f}</Badge>)}
                      </div>
                    )}
                    {row.policyReasons?.length ? <p className="text-sm text-muted-foreground">Held because {reasonText(row.policyReasons)}.</p> : null}
                  </div>
                )}

                <Field>
                  <div className="flex items-baseline justify-between">
                    <FieldLabel>Measured score</FieldLabel>
                    <span className="num text-sm text-muted-foreground">{score === row.aiScore ? 'as measured' : `${score - (row.aiScore ?? 0) > 0 ? '+' : ''}${score - (row.aiScore ?? 0)} from ${row.aiScore}`}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Button variant="outline" size="icon" onClick={() => setScore((s) => Math.max(0, s - 1))} aria-label="Lower score by 1"><Minus /></Button>
                    <Slider value={[score]} min={0} max={100} step={1} onValueChange={([v]) => setScore(v)} aria-label="Measured score" className="flex-1" />
                    <Button variant="outline" size="icon" onClick={() => setScore((s) => Math.min(100, s + 1))} aria-label="Raise score by 1"><Plus /></Button>
                    <span className="num w-9 text-right text-lg font-semibold">{score}</span>
                  </div>
                </Field>

                <Field>
                  <div className="flex items-baseline justify-between">
                    <FieldLabel>Meaning</FieldLabel>
                    <span className="num text-sm font-medium">{meaning > 0 ? '+' : ''}{meaning}</span>
                  </div>
                  <Slider value={[meaning]} min={-MEANING_RANGE} max={MEANING_RANGE} step={1} onValueChange={([v]) => setMeaning(v)} aria-label="Meaning adjustment" />
                  <p className="text-xs text-muted-foreground">Does it argue with the book, have an idea, sound like a person, name real things?</p>
                </Field>

                <div className="flex items-end justify-between rounded-lg bg-canvas px-4 py-3">
                  <div>
                    <p className="text-sm text-muted-foreground">Final score</p>
                    <p className="figure text-2xl font-semibold">{final}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-muted-foreground">Pays</p>
                    <p className="figure text-2xl font-semibold text-primary">{formatUsdc(pays)} <span className="text-base font-normal text-muted-foreground">USDC</span></p>
                  </div>
                </div>

                <Button size="xl" disabled={!!busy || pays <= 0} onClick={() => act('approve')}>
                  {busy === 'approve' && <Spinner data-icon="inline-start" />}
                  Approve and pay
                </Button>
              </FieldGroup>
            </CardContent>
            <CardFooter className="flex flex-col items-stretch gap-3">
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) void act('reject'); }}>
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (the uploader sees this)" maxLength={500} aria-label="Reject reason" />
                <Button type="submit" variant="outline" disabled={!reason.trim() || !!busy}>Reject</Button>
              </form>
              <div className="flex items-center justify-between">
                <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => act('rescore')}>
                  {busy === 'rescore' ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}Measure again
                </Button>
                <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"><Kbd>A</Kbd> approve <Kbd>↑↓</Kbd> score <Kbd>[ ]</Kbd> meaning <Kbd>J</Kbd><Kbd>K</Kbd> next</p>
              </div>
            </CardFooter>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{row.status === 'PayoutFailed' ? 'Payout failed' : row.status === 'Scoring' ? 'Not measured' : row.status === 'Paid' ? 'Paid' : row.status === 'Rejected' ? 'Rejected' : 'Paying'}</CardTitle>
              {row.status === 'Paid' && <CardDescription className="figure">{formatUsdc(row.rewardBaseUnits)} USDC at {row.finalScore}/100</CardDescription>}
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {row.status === 'Paid' && row.payoutTxId && (
                <Button variant="outline" asChild>
                  <a href={ALGORAND.explorerTxUrl(row.payoutTxId)} target="_blank" rel="noreferrer">View receipt on Lora<ExternalLink data-icon="inline-end" /></a>
                </Button>
              )}
              {row.status === 'Rejected' && <p className="text-sm">{row.rejectReason}</p>}
              {row.status === 'Scoring' && (
                <>
                  <p className="text-sm text-muted-foreground">{row.scoringError ?? 'This photo has not been measured yet.'}</p>
                  <Button disabled={!!busy} onClick={() => act('rescore')}>{busy === 'rescore' && <Spinner data-icon="inline-start" />}Measure again</Button>
                </>
              )}
              {(row.status === 'PayoutFailed' || stuck) && (
                <>
                  <p className="text-sm break-words text-muted-foreground">
                    {row.status === 'PayoutFailed' ? row.payoutError : row.status === 'Paying' ? 'The payout started but never finished.' : 'Approved, but the payout never started.'}
                  </p>
                  <p className="text-xs text-muted-foreground">Retrying re-prices against the treasury now and never pays twice.</p>
                  <Button disabled={!!busy} onClick={() => act('retry')}>{busy === 'retry' && <Spinner data-icon="inline-start" />}Retry payout</Button>
                </>
              )}
              {canReject && !reviewable && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) void act('reject'); }}>
                  <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (the uploader sees this)" maxLength={500} aria-label="Reject reason" />
                  <Button type="submit" variant="outline" disabled={!reason.trim() || !!busy}>Reject</Button>
                </form>
              )}
            </CardContent>
          </Card>
        )}

        <Marks dims={row.aiScoring?.dimensions ?? {}} measured={row.aiScoring?.features} model={row.aiScoring?.model} />
      </div>
    </>
  );
}

function Marks({ dims, measured, model }: { dims: DimensionScores; measured?: Measured; model?: string }) {
  const entries = (Object.keys(DIMENSION_LABELS) as Dimension[]).map((k) => [k, dims[k]] as const);
  if (!entries.some(([, v]) => v)) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Measured marks</CardTitle>
        {model && <CardDescription className="text-xs">{model}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="flex flex-col gap-3">
          {entries.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1">
              <div className="flex justify-between text-sm">
                <dt>{DIMENSION_LABELS[k]}</dt>
                <dd className="num font-medium">{v?.score ?? '–'}</dd>
              </div>
              <div className="h-1 rounded-full bg-muted" aria-hidden><div className="h-full rounded-full bg-foreground/80" style={{ width: `${(v?.score ?? 0) * 10}%` }} /></div>
              {v?.reason && <p className="text-xs text-muted-foreground">{v.reason}</p>}
            </div>
          ))}
        </dl>
        {measured && (
          <>
            <Separator />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {([
                ['Hand ink', pct(measured.handInk)],
                ['Margin ink', pct(measured.marginInk)],
                ['Pen colours', measured.colourFamilies],
                ['Underlines', measured.underlines],
                ['Pencil-like', pct(measured.faintInk)],
                ['Paper warmth', pct(measured.yellowing)],
                ['Print rhythm', pct(measured.printRegularity)],
                ['Photo quality', pct(measured.photoQuality)],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{k}</dt><dd className="num">{v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  );
}
