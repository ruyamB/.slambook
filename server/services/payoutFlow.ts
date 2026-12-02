import type { PoolClient } from 'pg';
import { query, withTransaction } from '../db/index';
import { readPayoutPolicy, type PayoutPolicy } from '../config/payoutPolicy';
import type { ContributionType } from './reward';
import { availableFunds, quotePage, treasuryHealth, type Quote } from './pricing';
import { decide, REASON_TEXT, type Decision } from './policy';
import { readTreasuryBalance, forgetTreasuryBalance } from './treasury';
import { runPayout, type PayoutOutcome } from './payout/index';
import { isOptedIntoUsdc } from './payout/algorandX402';

/**
 * The money path after a page is measured:
 *   read the treasury once → quote within what it can afford → reserve the quote
 *   → policy decides → AUTO pays now through x402, REVIEW waits for a person,
 *   DENY rejects pages with nothing to pay for.
 *
 * Quotes are reserved under a Postgres advisory lock, so concurrent uploads can
 * never be promised the same funds.
 */

const TREASURY_LOCK = `SELECT pg_advisory_xact_lock(hashtext('slambook:treasury'))`;

/** Statuses whose quote still holds treasury funds. */
const RESERVED_SQL = `
  SELECT COALESCE(SUM(quote_base_units), 0)::text AS n FROM contributions
   WHERE id <> $1 AND quote_base_units > 0
     AND (status IN ('Approved', 'Paying', 'PayoutFailed')
          OR (status = 'In Review' AND quote_expires_at > NOW()))`;

/** Automatic payouts in the last 24 h, paid or in flight. */
const AUTO_TODAY_SQL = `
  SELECT COALESCE(SUM(quote_base_units), 0)::text AS n, COUNT(*)::int AS pages FROM contributions
   WHERE id <> $1 AND policy_decision = 'auto' AND quoted_at > NOW() - INTERVAL '24 hours'
     AND status IN ('Approved', 'Paying', 'Paid', 'PayoutFailed')`;

export interface FlowResult {
  decision: Decision | 'manual';
  reasons: string[];
  quote: Quote;
  payout?: PayoutOutcome;
}

async function treasuryState(db: PoolClient, id: string, balance: number) {
  const reserved = Number((await db.query(RESERVED_SQL, [id])).rows[0].n);
  return { balanceBaseUnits: balance, reservedBaseUnits: reserved };
}

/** Quotes a freshly measured page, decides, and pays it right away when the rules allow. */
export async function quoteAndDecide(contributionId: string, policy: PayoutPolicy = readPayoutPolicy()): Promise<FlowResult | null> {
  const head = await query(`SELECT wallet_address, status FROM contributions WHERE id = $1`, [contributionId]);
  if (head.rowCount === 0 || head.rows[0].status !== 'In Review') return null;
  const wallet: string = head.rows[0].wallet_address;

  // The one treasury read for this upload, plus the wallet's ability to receive USDC.
  const [balance, optedIn] = await Promise.all([readTreasuryBalance(), isOptedIntoUsdc(wallet).catch(() => false)]);

  const result = await withTransaction(async (db) => {
    await db.query(TREASURY_LOCK);
    const r = await db.query(
      `SELECT type, status, ai_score, COALESCE(ai_scoring->'flags', '[]'::jsonb) AS flags FROM contributions WHERE id = $1 FOR UPDATE`,
      [contributionId],
    );
    const row = r.rows[0];
    if (!row || row.status !== 'In Review') return null;

    const t = await treasuryState(db, contributionId, balance);
    const quote = quotePage({ score: row.ai_score ?? 0, type: row.type as ContributionType, flags: row.flags }, t, policy);
    const walletToday = (await db.query(`${AUTO_TODAY_SQL} AND wallet_address = $2`, [contributionId, wallet])).rows[0];
    const globalToday = (await db.query(AUTO_TODAY_SQL, [contributionId])).rows[0];
    const { decision, reasons } = decide({
      quote,
      score: row.ai_score ?? 0,
      flags: row.flags,
      walletToday: { baseUnits: Number(walletToday.n), pages: walletToday.pages },
      globalTodayBaseUnits: Number(globalToday.n),
      optedIn,
      auditRoll: Math.random(),
    }, policy);

    await db.query(
      `UPDATE contributions
          SET quote_base_units = $2, quoted_at = NOW(), quote_expires_at = NOW() + ($3 || ' minutes')::interval,
              treasury_snapshot_base_units = $4, policy_decision = $5, policy_reasons = $6::jsonb, updated_at = NOW()
        WHERE id = $1`,
      [contributionId, quote.amountBaseUnits, String(policy.quoteTtlMinutes), balance, decision, JSON.stringify(reasons)],
    );
    if (decision === 'auto') {
      await db.query(
        `UPDATE contributions SET status = 'Approved', final_score = ai_score, rarity_score = ai_score,
                reward_base_units = quote_base_units, reviewed_at = NOW() WHERE id = $1`,
        [contributionId],
      );
    } else if (decision === 'deny') {
      await db.query(
        `UPDATE contributions SET status = 'Rejected', reject_reason = $2, reviewed_at = NOW() WHERE id = $1`,
        [contributionId, `Not paid: ${REASON_TEXT.ineligible}.`],
      );
    }
    return { decision, reasons, quote };
  });
  if (!result) return null;

  if (result.decision === 'auto') {
    const payout = await runPayout(contributionId);
    forgetTreasuryBalance();
    return { ...result, payout };
  }
  return result;
}

/**
 * A reviewer approves with a (possibly changed) score: re-price against a fresh
 * treasury read so the promise always fits what the treasury holds, then pay.
 */
export async function approveAndPay(
  contributionId: string,
  finalScore: number,
  meaningAdjust: number,
  policy: PayoutPolicy = readPayoutPolicy(),
): Promise<{ ok: false; status: number; error: string } | ({ ok: true } & FlowResult)> {
  forgetTreasuryBalance();
  const balance = await readTreasuryBalance();
  const priced = await withTransaction(async (db) => {
    await db.query(TREASURY_LOCK);
    const r = await db.query(`SELECT type, status FROM contributions WHERE id = $1 FOR UPDATE`, [contributionId]);
    const row = r.rows[0];
    if (!row) return { ok: false as const, status: 404, error: 'Not found' };
    if (row.status !== 'In Review') return { ok: false as const, status: 409, error: 'Only contributions in review can be approved' };

    // The reviewer overrules the classifier's flags by approving, so price the page as eligible.
    const quote = quotePage({ score: finalScore, type: row.type as ContributionType, flags: [] }, await treasuryState(db, contributionId, balance), policy);
    if (quote.amountBaseUnits <= 0) return { ok: false as const, status: 409, error: 'The treasury cannot afford a payout right now' };
    await db.query(
      `UPDATE contributions
          SET status = 'Approved', final_score = $2, rarity_score = $2, meaning_adjust = $3,
              quote_base_units = $4, reward_base_units = $4, quoted_at = NOW(), treasury_snapshot_base_units = $5,
              policy_decision = 'manual', reviewed_at = NOW(), updated_at = NOW()
        WHERE id = $1`,
      [contributionId, finalScore, meaningAdjust, quote.amountBaseUnits, balance],
    );
    return { ok: true as const, quote };
  });
  if (!priced.ok) return priced;

  const payout = await runPayout(contributionId);
  forgetTreasuryBalance();
  return { ok: true, decision: 'manual', reasons: [], quote: priced.quote, payout };
}

/** Treasury picture for the review desk. */
export async function treasurySummary(policy: PayoutPolicy = readPayoutPolicy()) {
  const balance = await readTreasuryBalance().catch(() => null);
  const reserved = Number((await query(RESERVED_SQL, ['']).then((r) => r.rows[0].n)));
  const today = (await query(AUTO_TODAY_SQL, [''])).rows[0];
  const available = balance === null ? null : availableFunds({ balanceBaseUnits: balance, reservedBaseUnits: reserved }, policy);
  return {
    balanceBaseUnits: balance,
    reservedBaseUnits: reserved,
    availableBaseUnits: available,
    health: available === null ? null : treasuryHealth(available, policy),
    autoTodayBaseUnits: Number(today.n),
    autoTodayPages: today.pages,
    policy: {
      autoEnabled: policy.autoEnabled,
      autoMinScore: policy.autoMinScore,
      autoMaxBaseUnits: policy.autoMaxBaseUnits,
      floorBaseUnits: policy.floorBaseUnits,
      floatBaseUnits: policy.floatBaseUnits,
      targetBaseUnits: policy.targetBaseUnits,
      maxSharePerPage: policy.maxSharePerPage,
      globalDailyMaxBaseUnits: policy.globalDailyMaxBaseUnits,
      walletDailyMaxBaseUnits: policy.walletDailyMaxBaseUnits,
      walletDailyMaxPages: policy.walletDailyMaxPages,
    },
  };
}
