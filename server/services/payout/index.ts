import { query, withTransaction } from '../../db/index.js';
import { USDC_ASA_ID } from '../../config/chain.js';
import type { PayableReward, SettledReward } from '../../x402/rewardResource.js';
import { computeReward, type ContributionType } from '../reward.js';
import { AlgorandX402Payout } from './algorandX402.js';
import type { PayoutProvider } from './types.js';

/** A payout stuck in `Paying` longer than this may be retried (after checking for a receipt). */
const STALE_PAYING_MS = 5 * 60 * 1000;

let provider: PayoutProvider = new AlgorandX402Payout();
export function setPayoutProvider(p: PayoutProvider) {
  provider = p;
}

export type PayoutOutcome =
  | { ok: true; txId: string; amountBaseUnits: string }
  | { ok: false; error: string; status: number };

/** Used by the x402 reward resource: payable only while locked in `Paying`. */
export async function findPayableReward(contributionId: string): Promise<PayableReward | null> {
  const r = await query(
    `SELECT id, wallet_address, reward_base_units FROM contributions
      WHERE id = $1 AND status = 'Paying' AND reward_base_units > 0`,
    [contributionId],
  );
  if (r.rowCount === 0) return null;
  const row = r.rows[0];
  return { contributionId: row.id, payTo: row.wallet_address, amountBaseUnits: String(row.reward_base_units) };
}

/** Idempotently records a settled x402 payout and marks the contribution Paid. */
export async function recordSettlement(s: SettledReward): Promise<void> {
  await withTransaction(async (db) => {
    await db.query(
      `INSERT INTO x402_settlements
         (contribution_id, recipient_address, payer, asset, amount_base_units, tx_id, x402_tx_id, network, status)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7, 'completed')
       ON CONFLICT (contribution_id) WHERE status = 'completed' AND network LIKE '%:%' DO NOTHING`,
      [s.contributionId, s.payTo, s.payer, USDC_ASA_ID, s.amountBaseUnits, s.txId, s.network],
    );
    await db.query(
      `UPDATE contributions
          SET status = 'Paid', payout_tx_id = $2, payout_error = NULL, updated_at = NOW()
        WHERE id = $1 AND status IN ('Paying', 'PayoutFailed')`,
      [s.contributionId, s.txId],
    );
  });
}

async function settledTxId(contributionId: string): Promise<string | null> {
  const r = await query(
    `SELECT tx_id FROM x402_settlements
      WHERE contribution_id = $1 AND status = 'completed' AND network LIKE '%:%' LIMIT 1`,
    [contributionId],
  );
  return r.rowCount ? r.rows[0].tx_id : null;
}

/**
 * Approves a reward and pays it. Locks the row Approved/PayoutFailed → Paying in a
 * transaction so concurrent clicks can never pay twice, then runs the x402 exchange.
 */
export async function runPayout(contributionId: string): Promise<PayoutOutcome> {
  const locked = await withTransaction(async (db) => {
    const r = await db.query(
      `SELECT id, wallet_address, type, final_score, quote_base_units, policy_decision, status, payout_started_at
         FROM contributions WHERE id = $1 FOR UPDATE`,
      [contributionId],
    );
    if (r.rowCount === 0) return { kind: 'error', error: 'Contribution not found', status: 404 } as const;
    const row = r.rows[0];

    const stalePaying =
      row.status === 'Paying' &&
      row.payout_started_at &&
      Date.now() - new Date(row.payout_started_at).getTime() > STALE_PAYING_MS;
    if (!['Approved', 'PayoutFailed'].includes(row.status) && !stalePaying) {
      return { kind: 'error', error: `Cannot pay a contribution in status "${row.status}"`, status: 409 } as const;
    }
    if (row.final_score === null) return { kind: 'error', error: 'No approved score', status: 409 } as const;
    // Approvals carried over from the original app were never priced under these rules.
    if (row.policy_decision === 'legacy') return { kind: 'error', error: 'Legacy approval from the original app: not payable', status: 409 } as const;

    // Pay exactly what was quoted and reserved against the treasury (pricing.ts).
    // Rows from before quotes existed fall back to the plain formula.
    const quoted = row.quote_base_units === null ? null : String(row.quote_base_units);
    const reward = { baseUnits: quoted ?? computeReward(row.final_score, row.type as ContributionType).baseUnits };
    if (reward.baseUnits === '0') {
      await db.query(
        `UPDATE contributions SET status = 'Paid', reward_base_units = 0, updated_at = NOW() WHERE id = $1`,
        [contributionId],
      );
      return { kind: 'zero' } as const;
    }
    await db.query(
      `UPDATE contributions
          SET status = 'Paying', reward_base_units = $2, payout_error = NULL,
              payout_started_at = NOW(), updated_at = NOW()
        WHERE id = $1`,
      [contributionId, reward.baseUnits],
    );
    return { kind: 'locked', payTo: row.wallet_address as string, amountBaseUnits: reward.baseUnits } as const;
  });

  if (locked.kind === 'error') return { ok: false, error: locked.error, status: locked.status };
  if (locked.kind === 'zero') return { ok: true, txId: '', amountBaseUnits: '0' };

  // A stale `Paying` row may already have settled on-chain before a crash.
  const existing = await settledTxId(contributionId);
  if (existing) {
    await query(`UPDATE contributions SET status = 'Paid', payout_tx_id = $2 WHERE id = $1`, [contributionId, existing]);
    return { ok: true, txId: existing, amountBaseUnits: locked.amountBaseUnits };
  }

  let receipt: Awaited<ReturnType<PayoutProvider['pay']>>;
  try {
    receipt = await provider.pay({ contributionId, payTo: locked.payTo, amountBaseUnits: locked.amountBaseUnits });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const settled = await settledTxId(contributionId);
    if (settled) return { ok: true, txId: settled, amountBaseUnits: locked.amountBaseUnits };
    await query(
      `UPDATE contributions SET status = 'PayoutFailed', payout_error = $2, updated_at = NOW()
        WHERE id = $1 AND status = 'Paying'`,
      [contributionId, message.slice(0, 1000)],
    );
    console.error(`[payout] ${contributionId} failed:`, message);
    return { ok: false, error: message, status: 502 };
  }

  // The money has moved on-chain from here on. A bookkeeping failure must never turn
  // this into PayoutFailed (a retry would pay twice): mark it Paid with the tx id.
  try {
    // The resource's afterSettle hook usually records this first; this is idempotent.
    await recordSettlement({ contributionId, payTo: locked.payTo, ...receipt });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[payout] ${contributionId} settled on-chain (${receipt.txId}) but recording the receipt failed:`, message);
    await query(
      `UPDATE contributions SET status = 'Paid', payout_tx_id = $2, payout_error = $3, updated_at = NOW()
        WHERE id = $1 AND status IN ('Paying', 'PayoutFailed')`,
      [contributionId, receipt.txId, `Paid on-chain; receipt not recorded: ${message}`.slice(0, 1000)],
    ).catch((e) => console.error(`[payout] ${contributionId} could not be marked Paid; tx ${receipt.txId}:`, e));
  }
  return { ok: true, txId: receipt.txId, amountBaseUnits: receipt.amountBaseUnits };
}
