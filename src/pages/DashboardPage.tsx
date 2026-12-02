import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ExternalLink, FileImage, ImageUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { PayoutTrack, StatusBadge } from '@/components/status';
import { useSlambookAuth } from '@/hooks/useSlambookAuth';
import { reasonText } from '@/lib/payoutReasons';
import { ALGORAND, formatUsdc } from '@/config/algorand';
import { DIMENSION_LABELS, type ContributionType, type Dimension, type SlambookContribution } from '@/types/slambook';
import { cn } from '@/lib/utils';

const TYPES: { id: ContributionType; label: string; multiplier: string }[] = [
  { id: 'marginalia', label: 'Margin notes', multiplier: '×1.45' },
  { id: 'pages', label: 'Whole page', multiplier: '×1' },
  { id: 'memory', label: 'Inscription', multiplier: '×1.2' },
];
const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.id, t.label])) as Record<ContributionType, string>;

/** What the page earned, or what it was quoted while it waits. */
function amountOf(c: SlambookContribution): { value: string | null; settled: boolean } {
  if (c.status === 'Paid') return { value: c.rewardBaseUnits, settled: true };
  if (c.quoteBaseUnits && Number(c.quoteBaseUnits) > 0) return { value: c.quoteBaseUnits, settled: false };
  return { value: null, settled: false };
}

export default function DashboardPage() {
  const { ready, walletAddress, contributions, usdcBaseUnits, usdcOptedIn, enableUsdc } = useSlambookAuth();
  if (ready && !walletAddress) return <Navigate to="/" replace />;

  const earned = contributions.filter((c) => c.status === 'Paid').reduce((s, c) => s + Number(c.rewardBaseUnits ?? 0), 0);
  const waiting = contributions.filter((c) => ['In Review', 'Approved', 'Paying'].includes(c.status));
  const latest = contributions[0];

  return (
    <div className="bg-canvas">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
            <p className="mt-1 text-muted-foreground">Upload a page you wrote in. Paid in USDC when it clears.</p>
          </div>
        </header>

        <Card className="py-0">
          <dl className="grid grid-cols-2 lg:grid-cols-4">
            <Stat label="Earned" value={formatUsdc(earned)} unit="USDC" />
            <Stat label="In wallet" value={usdcBaseUnits === null ? null : formatUsdc(usdcBaseUnits)} unit="USDC" />
            <Stat label="Waiting" value={String(waiting.length)} unit={waiting.length === 1 ? 'page' : 'pages'} />
            <Stat label="Submitted" value={String(contributions.length)} unit={contributions.length === 1 ? 'page' : 'pages'} />
          </dl>
        </Card>

        {usdcOptedIn === false && <EnableUsdc onEnable={enableUsdc} />}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Uploader />
          <LatestResult c={latest} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Your pages</CardTitle>
          </CardHeader>
          <CardContent>
            {contributions.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon"><FileImage /></EmptyMedia>
                  <EmptyTitle>No pages yet</EmptyTitle>
                  <EmptyDescription>Upload your first one above.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <PagesTable rows={contributions} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string | null; unit: string }) {
  return (
    <div className="flex flex-col gap-1 border-border px-6 py-5 not-first:border-l max-lg:[&:nth-child(3)]:border-l-0 max-lg:[&:nth-child(n+3)]:border-t">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-1.5">
        {value === null ? <Skeleton className="h-8 w-24" /> : <span className="figure text-[1.75rem] font-semibold tracking-tight">{value}</span>}
        <span className="text-sm text-muted-foreground">{unit}</span>
      </dd>
    </div>
  );
}

function EnableUsdc({ onEnable }: { onEnable: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Alert>
      <AlertTitle>Enable USDC to get paid</AlertTitle>
      <AlertDescription>Your wallet needs a one-time opt-in to testnet USDC before it can receive payouts.</AlertDescription>
      <AlertAction>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            if (await onEnable()) toast.success('USDC enabled');
            setBusy(false);
          }}
        >
          {busy && <Spinner data-icon="inline-start" />}
          Enable USDC
        </Button>
      </AlertAction>
    </Alert>
  );
}

function Uploader() {
  const { uploadPage } = useSlambookAuth();
  const input = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<ContributionType>('marginalia');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const choose = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return void toast.error('Choose a photo (JPEG, PNG or WebP).');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };
  const clear = () => {
    setFile(null);
    setPreview(null);
    setTitle('');
    if (input.current) input.current.value = '';
  };

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    const created = await uploadPage({ type, file, title: title.trim() || undefined });
    setBusy(false);
    if (!created) return;
    const quoted = formatUsdc(created.quoteBaseUnits);
    if (created.status === 'Approved' || created.status === 'Paying') toast.success(`Approved. ${quoted} USDC is on its way.`);
    else if (created.status === 'Paid') toast.success(`Paid ${formatUsdc(created.rewardBaseUnits)} USDC.`);
    else if (created.status === 'Rejected') toast.error(created.rejectReason ?? 'Nothing to pay for on this page.');
    else if (created.status === 'Scoring') toast.error("This photo couldn't be measured. Try a sharper, brighter shot.");
    else toast(`Quoted ${quoted} USDC. A reviewer checks this one first.`);
    clear();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Submit a page</CardTitle>
        <CardDescription>A clear photo of one page with your handwriting on it.</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <label
            htmlFor="page-photo"
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files?.[0]); }}
            className={cn(
              'relative flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border border-dashed border-input bg-canvas text-center transition-colors hover:border-primary/60 hover:bg-accent focus-within:ring-2 focus-within:ring-ring',
              drag && 'border-primary bg-accent',
            )}
          >
            {preview ? (
              <>
                <img src={preview} alt="Selected page" className="absolute inset-0 size-full object-contain p-2" />
                <Button type="button" variant="secondary" size="icon-sm" className="absolute top-2 right-2" aria-label="Remove photo" onClick={(e) => { e.preventDefault(); clear(); }}>
                  <X />
                </Button>
              </>
            ) : (
              <>
                <ImageUp className="size-6 text-muted-foreground" aria-hidden />
                <span className="font-medium">Drop a photo or browse</span>
                <span className="text-sm text-muted-foreground">JPEG, PNG or WebP, up to 4 MB</span>
              </>
            )}
            <input ref={input} id="page-photo" type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
          </label>

          <Field>
            <FieldLabel>What's on it</FieldLabel>
            <ToggleGroup type="single" variant="outline" value={type} onValueChange={(v) => v && setType(v as ContributionType)} className="w-full">
              {TYPES.map((t) => (
                <ToggleGroupItem key={t.id} value={t.id} className="flex-1 gap-1.5">
                  {t.label}<span className="num text-xs text-muted-foreground">{t.multiplier}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>

          <Field>
            <FieldLabel htmlFor="page-title">Book title <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
            <Input id="page-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} placeholder="e.g. Pride and Prejudice" />
          </Field>

          <Button size="xl" className="w-full" disabled={!file || busy} onClick={submit}>
            {busy && <Spinner data-icon="inline-start" />}
            {busy ? 'Measuring' : 'Submit page'}
          </Button>
        </FieldGroup>
      </CardContent>
    </Card>
  );
}

function LatestResult({ c }: { c: SlambookContribution | undefined }) {
  if (!c) {
    return (
      <Card className="h-full">
        <CardHeader>
          <CardTitle>Latest result</CardTitle>
          <CardDescription>Your score, quote and payout appear here seconds after you submit.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const amount = amountOf(c);
  const dims = (Object.keys(DIMENSION_LABELS) as Dimension[]).map((k) => [k, c.dimensions?.[k]?.score ?? null] as const);
  return (
    <Card className="h-full">
      <CardHeader>
        <CardDescription>Latest result</CardDescription>
        <CardTitle className="truncate text-lg">{c.title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <PayoutTrack status={c.status} />
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-sm text-muted-foreground">Score</p>
            <p className="figure text-4xl font-semibold tracking-tight">{c.score ?? '–'}<span className="text-lg font-normal text-muted-foreground">/100</span></p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">{amount.settled ? 'Paid' : 'Quote'}</p>
            <p className={cn('figure text-4xl font-semibold tracking-tight', amount.settled && 'text-settled')}>
              {amount.value ? formatUsdc(amount.value) : '–'}<span className="ml-1 text-lg font-normal text-muted-foreground">USDC</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={c.status} />
          {c.status === 'Paid' && c.payoutTxId && (
            <Button variant="link" size="sm" className="px-0" asChild>
              <a href={ALGORAND.explorerTxUrl(c.payoutTxId)} target="_blank" rel="noreferrer">View receipt<ExternalLink data-icon="inline-end" /></a>
            </Button>
          )}
          {c.status === 'In Review' && c.policyReasons?.length ? <p className="text-sm text-muted-foreground">{capitalise(reasonText(c.policyReasons))}.</p> : null}
          {c.status === 'Rejected' && c.rejectReason && <p className="text-sm text-muted-foreground">{c.rejectReason}</p>}
        </div>
        {c.dimensions && (
          <>
            <Separator />
            <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {dims.map(([k, v]) => (
                <div key={k} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-sm">
                    <dt className="text-muted-foreground">{DIMENSION_LABELS[k]}</dt>
                    <dd className="num font-medium">{v ?? '–'}</dd>
                  </div>
                  <div className="h-1 rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-foreground/80 transition-[width] duration-700" style={{ width: `${(v ?? 0) * 10}%` }} />
                  </div>
                </div>
              ))}
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function capitalise(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function PagesTable({ rows }: { rows: SlambookContribution[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Page</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Score</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead className="max-md:hidden">Submitted</TableHead>
          <TableHead className="text-right"><span className="sr-only">Receipt</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((c) => {
          const amount = amountOf(c);
          return (
            <TableRow key={c.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <Thumb id={c.id} />
                  <div className="min-w-0">
                    <p className="max-w-56 truncate font-medium">{c.title}</p>
                    <p className="text-xs text-muted-foreground">{TYPE_LABEL[c.type]}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell><StatusBadge status={c.status} /></TableCell>
              <TableCell className="num text-right">{c.score ?? '–'}</TableCell>
              <TableCell className={cn('num text-right', amount.settled && 'font-medium text-settled', !amount.settled && 'text-muted-foreground')}>
                {amount.value ? `${formatUsdc(amount.value)} USDC` : '–'}
              </TableCell>
              <TableCell className="text-muted-foreground max-md:hidden">{new Date(c.submittedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</TableCell>
              <TableCell className="text-right">
                {c.status === 'Paid' && c.payoutTxId ? (
                  <Button variant="ghost" size="icon-sm" asChild>
                    <a href={ALGORAND.explorerTxUrl(c.payoutTxId)} target="_blank" rel="noreferrer" aria-label={`Receipt for ${c.title}`}><ExternalLink /></a>
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** The uploader's own photo, fetched once a signed-in session exists. */
function Thumb({ id }: { id: string }) {
  const { fetchImage } = useSlambookAuth();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    void fetchImage(id).then((u) => {
      url = u;
      if (alive) setSrc(u);
    });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, fetchImage]);
  return useMemo(
    () => (src
      ? <img src={src} alt="" className="size-10 shrink-0 rounded-md border object-cover" />
      : <div className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-canvas"><FileImage className="size-4 text-muted-foreground" aria-hidden /></div>),
    [src],
  );
}
