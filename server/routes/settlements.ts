import { Router, Request, Response } from 'express';
import { query } from '../db/index.js';

const router = Router();

/**
 * GET /api/settlements?wallet=...  — public ledger of x402 reward payouts.
 * Payouts are started by an admin approval (see services/payout), never by users.
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const wallet = typeof req.query.wallet === 'string' ? req.query.wallet.trim() : undefined;
    const params: string[] = [];
    let sql = `
      SELECT
        id,
        contribution_id as "contributionId",
        recipient_address as "recipientAddress",
        payer,
        asset,
        amount_base_units as "amountBaseUnits",
        tx_id as "txId",
        network,
        status,
        settled_at as "settledAt"
      FROM x402_settlements
      WHERE network LIKE '%:%'`;
    if (wallet) {
      sql += ` AND recipient_address = $1`;
      params.push(wallet);
    }
    sql += ` ORDER BY settled_at DESC LIMIT 100`;
    const result = await query(sql, params);
    return res.json({ success: true, count: result.rowCount, settlements: result.rows });
  } catch (error) {
    console.error('Error fetching settlements:', error);
    return res.status(500).json({ error: 'Failed to fetch settlements' });
  }
});

export default router;
