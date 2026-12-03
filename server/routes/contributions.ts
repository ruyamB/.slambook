import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { query, withTransaction } from '../db/index.js';
import { requireWalletAuth, AuthenticatedRequest } from '../middleware/auth.js';
import { contributionTypeSchema, ALGORAND_ADDRESS } from '../validation.js';
import { scoreContribution } from '../services/scorer.js';
import { quoteAndDecide } from '../services/payoutFlow.js';
import { z } from 'zod';

const router = Router();

/** Public shape of a contribution (no image bytes, no internal errors). */
const CONTRIBUTION_SELECT = `
      SELECT
        id,
        wallet_address as "walletAddress",
        title,
        author,
        type,
        annotation,
        status,
        COALESCE(final_score, ai_score) as "score",
        ai_score as "aiScore",
        final_score as "finalScore",
        ai_scoring->'dimensions' as "dimensions",
        reward_base_units::text as "rewardBaseUnits",
        payout_tx_id as "payoutTxId",
        quote_base_units::text as "quoteBaseUnits",
        policy_decision as "policyDecision",
        policy_reasons as "policyReasons",
        reject_reason as "rejectReason",
        submitted_at as "submittedAt",
        updated_at as "updatedAt"
      FROM contributions`;

// GET /api/contributions?wallet=...
router.get('/', async (req: Request, res: Response) => {
  try {
    const parsed = ALGORAND_ADDRESS.safeParse(req.query.wallet);
    if (req.query.wallet && !parsed.success) {
      return res.status(400).json({ error: 'Invalid Algorand address in `wallet` query parameter' });
    }

    let sql = CONTRIBUTION_SELECT;
    const params: string[] = [];

    if (parsed.success && req.query.wallet) {
      sql += ` WHERE wallet_address = $1`;
      params.push(parsed.data);
    }

    sql += ` ORDER BY submitted_at DESC LIMIT 100`;

    const result = await query(sql, params);
    return res.json({
      success: true,
      count: result.rowCount,
      contributions: result.rows,
    });
  } catch (error: any) {
    console.error('Error fetching contributions from Neon DB:', error);
    return res.status(500).json({ error: 'Failed to fetch contributions' });
  }
});

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // Vercel caps request bodies at ~4.5 MB; the client compresses first.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|png|webp)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG, PNG or WebP images are allowed'));
  },
});

const uploadFieldsSchema = z.object({
  title: z.string().trim().max(300).optional().default(''),
  author: z.string().trim().max(200).optional().default(''),
  type: contributionTypeSchema.optional().default('marginalia'),
});

/**
 * POST /api/contributions  (wallet auth; multipart: image, type, title?, author?)
 * Stores the photo, measures it with the visual classifier, quotes what the
 * treasury can afford, and pays it immediately when the payout policy allows
 * (otherwise it waits for a reviewer). The wallet address comes only from the
 * verified signature. Responds as soon as the quote is decided; an automatic
 * payout then settles in the background (waitUntil), and the dashboard polls.
 */
router.post('/', requireWalletAuth, (req, res, next) => {
  upload.single('image')(req, res, (err: unknown) => {
    if (err) {
      const message = (err as { code?: string }).code === 'LIMIT_FILE_SIZE' ? 'Image is larger than 4 MB' : (err as Error).message;
      return res.status(400).json({ error: message });
    }
    next();
  });
}, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const walletAddress = req.user!.walletAddress;
    const fields = uploadFieldsSchema.safeParse(req.body ?? {});
    if (!fields.success) return res.status(400).json({ error: 'Invalid fields' });
    if (!req.file) return res.status(400).json({ error: 'A photo of the page is required (field "image")' });

    const { title, author, type } = fields.data;
    const sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    const dupe = await query(
      `SELECT c.id FROM contribution_images i JOIN contributions c ON c.id = i.contribution_id WHERE i.sha256 = $1 LIMIT 1`,
      [sha256],
    );
    if (dupe.rowCount) return res.status(409).json({ error: 'This exact photo was already submitted', contributionId: dupe.rows[0].id });

    const contribId = `SB-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    try {
      await withTransaction(async (db) => {
        await db.query(
          `INSERT INTO users (wallet_address, network, last_seen_at) VALUES ($1, 'testnet', NOW())
           ON CONFLICT (wallet_address) DO UPDATE SET last_seen_at = NOW()`,
          [walletAddress],
        );
        await db.query(
          `INSERT INTO contributions (id, wallet_address, title, author, type, annotation, rarity_score, status, tokens_earned, sha256_hash, submitted_at)
           VALUES ($1, $2, $3, $4, $5, '', 0, 'Scoring', 0, $6, NOW())`,
          [contribId, walletAddress, title || 'Untitled page', author || 'Unknown', type, sha256],
        );
        await db.query(
          `INSERT INTO contribution_images (contribution_id, mime_type, bytes, sha256) VALUES ($1, $2, $3, $4)`,
          [contribId, req.file!.mimetype, req.file!.buffer, sha256],
        );
      });
    } catch (err) {
      // The SELECT above is only a fast path: two identical uploads arriving together
      // both pass it, and the unique index lets exactly one of them in.
      const pgErr = err as { code?: string; constraint?: string };
      if (pgErr.code === '23505' && pgErr.constraint === 'uniq_contribution_image_sha256') {
        const first = await query(`SELECT contribution_id AS id FROM contribution_images WHERE sha256 = $1`, [sha256]);
        return res.status(409).json({ error: 'This exact photo was already submitted', contributionId: first.rows[0]?.id });
      }
      throw err;
    }

    const scored = await scoreContribution(contribId);
    let flow = null;
    if (scored.ok) {
      try {
        flow = await quoteAndDecide(contribId);
      } catch (err) {
        // The page stays In Review without a quote; a reviewer can still approve it.
        console.error('[upload] quote/payout failed:', err);
      }
    }
    const row = await query(`${CONTRIBUTION_SELECT} WHERE id = $1`, [contribId]);
    return res.status(201).json({
      success: true,
      scored: scored.ok,
      decision: flow?.decision ?? null,
      paying: flow?.payoutStarted ?? false,
      contribution: row.rows[0],
    });
  } catch (error) {
    console.error('[upload] failed:', error);
    return res.status(500).json({ error: 'Failed to save your upload' });
  }
});

/** GET /api/contributions/:id/image  — the uploader's own photo. */
router.get('/:id/image', requireWalletAuth, async (req: AuthenticatedRequest, res: Response) => {
  const r = await query(
    `SELECT i.mime_type, i.bytes FROM contribution_images i JOIN contributions c ON c.id = i.contribution_id
      WHERE c.id = $1 AND c.wallet_address = $2`,
    [req.params.id, req.user!.walletAddress],
  );
  if (r.rowCount === 0) return res.status(404).json({ error: 'Not found' });
  res.setHeader('Content-Type', r.rows[0].mime_type);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  return res.send(r.rows[0].bytes);
});

// GET /api/contributions/stats
router.get('/stats', async (_req: Request, res: Response) => {
  try {
    const statsResult = await query(`
      SELECT
        COUNT(*)::int as "totalContributions",
        COALESCE(SUM(reward_base_units) FILTER (WHERE status = 'Paid'), 0)::text as "totalPaidBaseUnits",
        COUNT(*) FILTER (WHERE status = 'Paid')::int as "totalPaid",
        COUNT(DISTINCT wallet_address)::int as "uniqueContributors"
      FROM contributions;
    `);

    return res.json({
      success: true,
      stats: statsResult.rows[0],
    });
  } catch (error: any) {
    console.error('Error fetching stats from Neon DB:', error);
    return res.status(500).json({ error: 'Failed to fetch protocol stats' });
  }
});

export default router;
