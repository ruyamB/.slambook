import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { query } from '../db/index';
import { issueAdminToken, requireAdmin, AdminRequest } from '../middleware/admin';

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

/**
 * GET /api/admin/contributions
 * Full contribution queue for the admin review table.
 */
router.get('/contributions', async (_req: Request, res: Response) => {
  try {
    const result = await query(`
      SELECT
        id,
        wallet_address as "walletAddress",
        title,
        author,
        type,
        annotation,
        rarity_score as "rarityScore",
        status,
        tokens_earned as "tokensEarned",
        sha256_hash as "sha256Hash",
        submitted_at as "submittedAt",
        updated_at as "updatedAt"
      FROM contributions
      ORDER BY submitted_at DESC
      LIMIT 500;
    `);
    return res.json({ success: true, count: result.rowCount, contributions: result.rows });
  } catch (error: any) {
    console.error('[Admin] Error listing contributions:', error);
    return res.status(500).json({ error: 'Failed to list contributions' });
  }
});

const scoreSchema = z.object({
  rarityScore: z.number().int().min(0).max(100),
});

/**
 * POST /api/admin/contributions/:id/score
 * Admin verifies the submission and assigns the memory score.
 * Pipeline transition: Pending -> Validated. Tokens are derived server-side.
 */
router.post('/contributions/:id/score', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const data = parseBody(scoreSchema, req, res);
    if (!data) return;
    const { rarityScore } = data as z.infer<typeof scoreSchema>;

    const current = await query('SELECT status FROM contributions WHERE id = $1', [req.params.id]);
    if (current.rowCount === 0) {
      return res.status(404).json({ error: 'Contribution not found' });
    }
    if (current.rows[0].status !== 'Pending') {
      return res.status(409).json({ error: `Expected status 'Pending', found '${current.rows[0].status}'` });
    }

    const typeResult = await query('SELECT type FROM contributions WHERE id = $1', [req.params.id]);
    const type = typeResult.rows[0].type as 'pages' | 'marginalia' | 'memory';
    const multiplier = type === 'marginalia' ? 1.45 : type === 'memory' ? 1.2 : 1.0;
    const tokensEarned = Math.floor(rarityScore * multiplier);

    await query(
      `UPDATE contributions SET status = 'Validated', rarity_score = $1, tokens_earned = $2, updated_at = NOW() WHERE id = $3`,
      [rarityScore, tokensEarned, req.params.id]
    );
    await query(
      `INSERT INTO validator_audits (contribution_id, agent_id, score, findings, consensus_reached)
       VALUES ($1, 'admin-review', $2, '{"reviewer": "admin", "manual": true}'::jsonb, true)`,
      [req.params.id, rarityScore]
    );

    return res.json({
      success: true,
      contribution: { id: req.params.id, status: 'Validated', rarityScore, tokensEarned },
    });
  } catch (error: any) {
    console.error('[Admin] Error scoring contribution:', error);
    return res.status(500).json({ error: 'Failed to score contribution' });
  }
});

/**
 * POST /api/admin/contributions/:id/term-sheet
 * Releases the term sheet for the contributor to see.
 * Pipeline transition: Validated -> Term Sheet Issued.
 */
router.post('/contributions/:id/term-sheet', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const current = await query('SELECT status FROM contributions WHERE id = $1', [req.params.id]);
    if (current.rowCount === 0) {
      return res.status(404).json({ error: 'Contribution not found' });
    }
    if (current.rows[0].status !== 'Validated') {
      return res.status(409).json({ error: `Expected status 'Validated', found '${current.rows[0].status}'` });
    }

    await query(
      `UPDATE contributions SET status = 'Term Sheet Issued', updated_at = NOW() WHERE id = $1`,
      [req.params.id]
    );
    return res.json({ success: true, contribution: { id: req.params.id, status: 'Term Sheet Issued' } });
  } catch (error: any) {
    console.error('[Admin] Error issuing term sheet:', error);
    return res.status(500).json({ error: 'Failed to issue term sheet' });
  }
});

/**
 * POST /api/admin/contributions/:id/approve
 * Final admin confirmation. The contributor can then trigger X402 settlement.
 * Pipeline transition: Term Sheet Issued -> Approved.
 */
router.post('/contributions/:id/approve', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const current = await query('SELECT status FROM contributions WHERE id = $1', [req.params.id]);
    if (current.rowCount === 0) {
      return res.status(404).json({ error: 'Contribution not found' });
    }
    if (current.rows[0].status !== 'Term Sheet Issued') {
      return res.status(409).json({ error: `Expected status 'Term Sheet Issued', found '${current.rows[0].status}'` });
    }

    await query(
      `UPDATE contributions SET status = 'Approved', updated_at = NOW() WHERE id = $1`,
      [req.params.id]
    );
    return res.json({ success: true, contribution: { id: req.params.id, status: 'Approved' } });
  } catch (error: any) {
    console.error('[Admin] Error approving contribution:', error);
    return res.status(500).json({ error: 'Failed to approve contribution' });
  }
});

export default router;
