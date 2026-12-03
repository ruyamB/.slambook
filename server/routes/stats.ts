import { Router, type Request, type Response } from 'express';
import { query } from '../db/index.js';
import { readPayoutPolicy } from '../config/payoutPolicy.js';
import { treasurySummary } from '../services/payoutFlow.js';

const router = Router();

export type HealthBand = 'strong' | 'steady' | 'low' | 'empty';

/** Coarse treasury health for the public site (the exact numbers stay on the review desk). */
export function healthBand(availableBaseUnits: number | null, health: number | null): HealthBand {
  if (!availableBaseUnits || availableBaseUnits <= 0 || health === null) return 'empty';
  if (health >= 1) return 'strong';
  if (health >= 0.4) return 'steady';
  return 'low';
}

/** "KGS5…LEFE": enough to recognise your own payout, not a directory of wallets. */
export function shortWallet(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

/**
 * GET /api/stats/public: what the landing page shows, all of it public on-chain
 * anyway. Totals, a coarse treasury band, the measured time from decision to
 * receipt for automatic payouts, and the latest settlements (short wallets only).
 */
router.get('/public', async (_req: Request, res: Response) => {
  try {
    const policy = readPayoutPolicy();
    const [totals, recent, speed, treasury] = await Promise.all([
      query(`
        SELECT COUNT(*)::int AS pages,
               COALESCE(SUM(amount_base_units), 0)::text AS paid,
               COUNT(DISTINCT recipient_address)::int AS contributors
          FROM x402_settlements WHERE status = 'completed' AND network LIKE '%:%'`),
      query(`
        SELECT amount_base_units::text AS amount, tx_id, recipient_address, settled_at
          FROM x402_settlements WHERE status = 'completed' AND network LIKE '%:%'
         ORDER BY settled_at DESC LIMIT 5`),
      query(`
        SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (s.settled_at - c.quoted_at)))::float AS median_s
          FROM x402_settlements s JOIN contributions c ON c.id = s.contribution_id
         WHERE c.policy_decision = 'auto' AND s.status = 'completed' AND s.settled_at > c.quoted_at`),
      treasurySummary(policy).catch(() => null),
    ]);
    res.setHeader('Cache-Control', 'public, max-age=30');
    return res.json({
      paid: {
        pages: totals.rows[0].pages,
        usdcBaseUnits: totals.rows[0].paid,
        contributors: totals.rows[0].contributors,
      },
      payoutSeconds: speed.rows[0]?.median_s ?? null,
      treasury: {
        band: healthBand(treasury?.availableBaseUnits ?? null, treasury?.health ?? null),
        autoPayouts: policy.autoEnabled,
      },
      recent: recent.rows.map((r) => ({
        amountBaseUnits: r.amount,
        txId: r.tx_id,
        wallet: shortWallet(r.recipient_address),
        settledAt: r.settled_at,
      })),
    });
  } catch (error) {
    console.error('[stats] public stats failed:', error);
    return res.status(500).json({ error: 'Stats are unavailable right now' });
  }
});

export default router;
