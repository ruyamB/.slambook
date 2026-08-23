import { Router, Request, Response } from 'express';
import { query } from '../db/index';
import { requireWalletAuth, AuthenticatedRequest } from '../middleware/auth';
import { settleContribution } from '../services/settlement';

const router = Router();

/**
 * POST /api/settlements/:contributionId  (requires signed auth)
 * Executes the X402 settlement for a contribution in 'Term Sheet Issued' state.
 */
router.post('/:contributionId', requireWalletAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const network = (req.body?.network === 'mainnet' ? 'mainnet' : 'testnet') as 'mainnet' | 'testnet';
    const result = await settleContribution(req.params.contributionId, req.user!.walletAddress, network);

    if (!result.settled && result.reason && !result.reason.startsWith('Ledgered')) {
      const status = result.reason.includes('not found') ? 404
        : result.reason.includes('owner') ? 403
        : 409;
      return res.status(status).json({ success: false, error: result.reason });
    }

    return res.json({ success: true, ...result });
  } catch (error: any) {
    console.error('Error settling contribution:', error);
    return res.status(500).json({ error: 'Failed to execute settlement' });
  }
});

// GET /api/settlements?wallet=... — public ledger view
router.get('/', async (req: Request, res: Response) => {
  try {
    const wallet = typeof req.query.wallet === 'string' ? req.query.wallet.trim() : undefined;

    let sql = `
      SELECT
        id,
        contribution_id as "contributionId",
        recipient_address as "recipientAddress",
        amount_microalgos as "amountMicroAlgos",
        amount_algo as "amountAlgo",
        tx_id as "txId",
        x402_tx_id as "x402TxId",
        network,
        status,
        settled_at as "settledAt"
      FROM x402_settlements
    `;
    const params: string[] = [];
    if (wallet) {
      sql += ` WHERE recipient_address = $1`;
      params.push(wallet);
    }
    sql += ` ORDER BY settled_at DESC LIMIT 100`;

    const result = await query(sql, params);
    return res.json({ success: true, count: result.rowCount, settlements: result.rows });
  } catch (error: any) {
    console.error('Error fetching settlements:', error);
    return res.status(500).json({ error: 'Failed to fetch settlements' });
  }
});

export default router;
