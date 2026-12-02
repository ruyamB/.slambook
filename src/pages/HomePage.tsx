import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { WalletButton } from '@/components/WalletButton';
import { Story } from '@/components/landing/Story';
import { usePublicStats, type PublicStats } from '@/hooks/usePublicStats';
import { ALGORAND, formatUsdc } from '@/config/algorand';

function ago(iso: string): string {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

/** The book, moving. Muted, looping, paused when off-screen; a still frame for reduced motion. */
function HeroVideo({ stats }: { stats: PublicStats | null }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      v.removeAttribute('autoplay');
      v.pause();
      return;
    }
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.1 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  const last = stats?.recent[0];
  return (
    <div className="relative h-full min-h-[22rem] overflow-hidden rounded-2xl bg-[#e9e2d6] lg:rounded-r-none">
      <video
        ref={video}
        className="absolute inset-0 size-full object-cover"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        poster="/media/hero-pages.jpg"
        aria-hidden
      >
        <source src="/media/hero-pages.webm" type="video/webm" />
        <source src="/media/hero-pages.mp4" type="video/mp4" />
      </video>
      {last && (
        <a
          href={ALGORAND.explorerTxUrl(last.txId)}
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-5 left-5 flex items-center gap-3 rounded-xl bg-background/95 px-4 py-3 shadow-lg ring-1 ring-border backdrop-blur transition-transform hover:-translate-y-0.5"
        >
          <span className="size-2 rounded-full bg-settled" aria-hidden />
          <span className="flex flex-col leading-tight">
            <span className="figure font-semibold">+{formatUsdc(last.amountBaseUnits)} USDC</span>
            <span className="text-xs text-muted-foreground">Paid to <span className="font-mono">{last.wallet}</span> {ago(last.settledAt)}</span>
          </span>
          <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
        </a>
      )}
    </div>
  );
}

function HeroStat({ value, label }: { value: string | null; label: string }) {
  return (
    <div>
      <dd className="figure text-2xl font-semibold tracking-tight">{value ?? <Skeleton className="h-7 w-20" />}</dd>
      <dt className="mt-0.5 text-sm text-muted-foreground">{label}</dt>
    </div>
  );
}

export default function HomePage() {
  const stats = usePublicStats();
  const seconds = stats?.payoutSeconds;
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 pt-14 pb-16 sm:px-8 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-0 lg:pr-0">
          <div className="lg:col-span-5">
            <h1 className="display text-[clamp(2.9rem,6.2vw,5.4rem)]">Your margin notes are worth money.</h1>
            <p className="mt-6 max-w-md text-lg text-muted-foreground">Photograph a page you wrote in. It's measured in a second and paid in USDC.</p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <WalletButton size="xl" />
              <Button variant="ghost" size="xl" asChild><Link to="/how">How it works</Link></Button>
            </div>
            <dl className="mt-12 flex gap-10 border-t pt-6">
              <HeroStat value={stats ? `${formatUsdc(stats.paid.usdcBaseUnits)}` : null} label="USDC paid out" />
              <HeroStat value={stats ? String(stats.paid.pages) : null} label="Pages paid" />
              <HeroStat value={stats ? (seconds ? `${Math.round(seconds)}s` : 'under 15s') : null} label="Typical payout" />
            </dl>
          </div>
          <div className="lg:col-span-7 lg:h-[min(78dvh,46rem)]">
            <HeroVideo stats={stats} />
          </div>
        </div>
      </section>

      <Story />

      <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="display text-4xl">Every payout is on-chain.</h2>
            <p className="mt-4 max-w-md text-muted-foreground">Each one is a USDC transfer on Algorand you can open and check. These are the latest.</p>
          </div>
          <div className="lg:col-span-7">
            {!stats ? (
              <Skeleton className="h-56 w-full" />
            ) : stats.recent.length === 0 ? (
              <p className="rounded-xl border bg-canvas px-6 py-10 text-center text-muted-foreground">No payouts yet. Yours could be the first.</p>
            ) : (
              <ul className="divide-y rounded-xl border">
                {stats.recent.map((r) => (
                  <li key={r.txId}>
                    <a href={ALGORAND.explorerTxUrl(r.txId)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-canvas">
                      <span className="flex flex-col">
                        <span className="figure font-semibold text-settled">+{formatUsdc(r.amountBaseUnits)} USDC</span>
                        <span className="text-sm text-muted-foreground">to <span className="font-mono">{r.wallet}</span></span>
                      </span>
                      <span className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span className="font-mono max-sm:hidden">{r.txId.slice(0, 8)}…</span>
                        {ago(r.settledAt)}
                        <ExternalLink className="size-3.5" aria-hidden />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="border-t bg-canvas">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-5 py-20 sm:px-8 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="display max-w-2xl text-4xl">Got a book you wrote in? Start with one page.</h2>
          <WalletButton size="xl" />
        </div>
      </section>
    </>
  );
}
