import { useEffect, useState } from 'react';

export interface PublicStats {
  paid: { pages: number; usdcBaseUnits: string; contributors: number };
  payoutSeconds: number | null;
  treasury: { band: 'strong' | 'steady' | 'low' | 'empty'; autoPayouts: boolean };
  recent: { amountBaseUnits: string; txId: string; wallet: string; settledAt: string }[];
}

/** Live, public numbers for the landing page (server/routes/stats.ts). */
export function usePublicStats(): PublicStats | null {
  const [stats, setStats] = useState<PublicStats | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch('/api/stats/public')
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => { if (alive && s) setStats(s); })
        .catch(() => {});
    void load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return stats;
}
