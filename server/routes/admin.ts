import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { query } from '../db/index';
import { issueAdminToken, requireAdmin, type AdminRequest } from '../middleware/admin';
import { getTreasury, PAYOUT_NETWORK } from '../config/chain';
import { computeReward, usdcPerPoint, TYPE_MULTIPLIERS } from '../services/reward';
import { runPayout } from '../services/payout/index';
import { scoreContribution, recordTrainingExample } from '../services/scorer';
import { applyMeaning, MEANING_RANGE } from '../services/rubric';

const router = Router();

function parseBody(schema: z.ZodTypeAny, req: Request, res: Response): unknown | null {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      error: 'Invalid request body',
      details: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return null;
  }
  return result.data;
}

/**
 * POST /api/admin/auth
 * Exchanges the admin password for a time-limited session token.
 */
router.post('/auth', (req: Request, res: Response) => {
  const data = parseBody(z.object({ password: z.string().min(1).max(200) }), req, res);
  if (!data) return;

  const provided = Buffer.from((data as { password: string }).password);
  const expected = Buffer.from(process.env.ADMIN_PASSWORD || '');

  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    // Constant-ish time; add small delay to blunt brute force
    return res.status(401).json({ error: 'Invalid admin password' });
  }

  return res.json({ success: true, token: issueAdminToken() });
});

// All routes below require an admin session
router.use(requireAdmin);

const ADMIN_SELECT = `
  SELECT
    c.id,
    c.wallet_address as "walletAddress",
    c.title,
    c.author,
    c.type,
    c.status,
    c.ai_score as "aiScore",
    c.final_score as "finalScore",
    c.meaning_adjust as "meaningAdjust",
    c.ai_scoring as "aiScoring",
    c.scoring_error as "scoringError",
    c.scoring_attempts as "scoringAttempts",
    c.reward_base_units::text as "rewardBaseUnits",
    c.payout_tx_id as "payoutTxId",
    c.payout_error as "payoutError",
    c.reject_reason as "rejectReason",
    c.submitted_at as "submittedAt",
    c.updated_at as "updatedAt"
  FROM contributions c`;

/**
 * GET /api/admin/contributions?status=In%20Review
 * Review queue plus the reward settings the UI needs for its live "Pays X USDC" preview.
 */
router.get('/contributions', async (req: Request, res: Response) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const params: string[] = [];
    let sql = ADMIN_SELECT;
    if (status) {
      sql += ` WHERE c.status = $1`;
      params.push(status);
    }
    sql += ` ORDER BY (c.status = 'In Review') DESC, c.submitted_at ASC LIMIT 200`;
    const [rows, counts] = await Promise.all([
      query(sql, params),
      query(`SELECT status, COUNT(*)::int AS n FROM contributions GROUP BY status`),
    ]);
    const treasury = getTreasury();
    return res.json({
      success: true,
      contributions: rows.rows,
      counts: Object.fromEntries(counts.rows.map((r) => [r.status, r.n])),
      reward: { usdcPerPoint: usdcPerPoint(), multipliers: TYPE_MULTIPLIERS },
      treasury: treasury ? { address: treasury.address, network: PAYOUT_NETWORK } : null,
    });
  } catch (error) {
    console.error('Error fetching admin contributions:', error);
    return res.status(500).json({ error: 'Failed to fetch contributions' });
  }
});

/** GET /api/admin/contributions/:id/image */
router.get('/contributions/:id/image', async (req: Request, res: Response) => {
  const r = await query(`SELECT mime_type, bytes FROM contribution_images WHERE contribution_id = $1`, [req.params.id]);
  if (r.rowCount === 0) return res.status(404).json({ error: 'No image' });
  res.setHeader('Content-Type', r.rows[0].mime_type);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.send(r.rows[0].bytes);
});

/**
 * POST /api/admin/contributions/:id/approve  { visualScore, meaningAdjust? }
 * The reviewer keeps or corrects the measured score (visualScore) and adds a
 * meaning adjustment of −20…+20 for what pixels can't show. Final score =
 * visual + meaning, clamped to 0–100. Pays the reward through x402 and logs the
 * decision as a training example. The older { finalScore } body still works.
 */
const approveSchema = z.union([
  z.object({ visualScore: z.number().int().min(0).max(100), meaningAdjust: z.number().int().min(-MEANING_RANGE).max(MEANING_RANGE).default(0) }),
  z.object({ finalScore: z.number().int().min(0).max(100) }),
]);
router.post('/contributions/:id/approve', async (req: AdminRequest, res: Response) => {
  const body = parseBody(approveSchema, req, res) as { visualScore: number; meaningAdjust: number } | { finalScore: number } | null;
  if (!body) return;
  const meaningAdjust = 'visualScore' in body ? body.meaningAdjust : 0;
  const data = { finalScore: 'visualScore' in body ? applyMeaning(body.visualScore, body.meaningAdjust) : body.finalScore };
  try {
    const updated = await query(
      `UPDATE contributions
          SET status = 'Approved', final_score = $2, rarity_score = $2, meaning_adjust = $3, reviewed_at = NOW(), updated_at = NOW()
        WHERE id = $1 AND status = 'In Review'
        RETURNING ai_score, type`,
      [req.params.id, data.finalScore, meaningAdjust],
    );
    if (updated.rowCount === 0) return res.status(409).json({ error: 'Only contributions in review can be approved' });

    const { ai_score: aiScore, type } = updated.rows[0];
    const reward = computeReward(data.finalScore, type);
    await query(
      `INSERT INTO validator_audits (contribution_id, agent_id, score, findings, consensus_reached)
       VALUES ($1, 'admin-review', $2, $3::jsonb, true)`,
      [req.params.id, data.finalScore, JSON.stringify({ aiScore, finalScore: data.finalScore, meaningAdjust, delta: aiScore === null ? null : data.finalScore - aiScore, rewardBaseUnits: reward.baseUnits })],
    );
    await recordTrainingExample(String(req.params.id), 'approved', data.finalScore, meaningAdjust);

    const payout = await runPayout(String(req.params.id));
    if (!payout.ok) return res.status(payout.status).json({ approved: true, paid: false, error: payout.error });
    return res.json({ approved: true, paid: true, txId: payout.txId, amountBaseUnits: payout.amountBaseUnits });
  } catch (error) {
    console.error('Error approving contribution:', error);
    return res.status(500).json({ error: 'Failed to approve contribution' });
  }
});

/** POST /api/admin/contributions/:id/retry-payout */
router.post('/contributions/:id/retry-payout', async (req: AdminRequest, res: Response) => {
  const payout = await runPayout(String(req.params.id));
  if (!payout.ok) return res.status(payout.status).json({ paid: false, error: payout.error });
  return res.json({ paid: true, txId: payout.txId, amountBaseUnits: payout.amountBaseUnits });
});

/** POST /api/admin/contributions/:id/reject  { reason } */
router.post('/contributions/:id/reject', async (req: AdminRequest, res: Response) => {
  const data = parseBody(z.object({ reason: z.string().trim().min(1).max(500) }), req, res) as { reason: string } | null;
  if (!data) return;
  const r = await query(
    `UPDATE contributions SET status = 'Rejected', reject_reason = $2, reviewed_at = NOW(), updated_at = NOW()
      WHERE id = $1 AND status IN ('Scoring', 'In Review') RETURNING id`,
    [req.params.id, data.reason],
  );
  if (r.rowCount === 0) return res.status(409).json({ error: 'Only contributions awaiting review can be rejected' });
  await query(
    `INSERT INTO validator_audits (contribution_id, agent_id, score, findings, consensus_reached)
     VALUES ($1, 'admin-review', 0, $2::jsonb, true)`,
    [req.params.id, JSON.stringify({ rejected: true, reason: data.reason })],
  );
  await recordTrainingExample(String(req.params.id), 'rejected', null, 0);
  return res.json({ rejected: true });
});

/** POST /api/admin/contributions/:id/rescore — measures the photo again (e.g. after the weights were retrained). */
router.post('/contributions/:id/rescore', async (req: AdminRequest, res: Response) => {
  const r = await query(
    `UPDATE contributions SET status = 'Scoring', updated_at = NOW()
      WHERE id = $1 AND status IN ('Scoring', 'In Review') RETURNING id`,
    [req.params.id],
  );
  if (r.rowCount === 0) return res.status(409).json({ error: 'Only contributions awaiting review can be re-scored' });
  const scored = await scoreContribution(String(req.params.id));
  return res.status(scored.ok ? 200 : 422).json({ scored: scored.ok, score: scored.score, error: scored.error });
});

export default router;
