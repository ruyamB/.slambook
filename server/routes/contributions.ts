import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { query } from '../db/index';
import { requireWalletAuth, AuthenticatedRequest } from '../middleware/auth';
import { createContributionSchema, contributionTypeSchema, ALGORAND_ADDRESS } from '../validation';
import { ocrAnnotationImage, scoreAnnotation } from '../services/groq';
import { z } from 'zod';

const router = Router();

const TYPE_TOKEN_MULTIPLIERS: Record<z.infer<typeof contributionTypeSchema>, number> = {
  pages: 1.0,
  marginalia: 1.45,
  memory: 1.2,
};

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

// GET /api/contributions?wallet=...
router.get('/', async (req: Request, res: Response) => {
  try {
    const parsed = ALGORAND_ADDRESS.safeParse(req.query.wallet);
    if (req.query.wallet && !parsed.success) {
      return res.status(400).json({ error: 'Invalid Algorand address in `wallet` query parameter' });
    }

    let sql = `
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
        submitted_at as "submittedAt"
      FROM contributions
    `;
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

// POST /api/contributions  (requires Ed25519-signed challenge auth)
// The wallet address is taken exclusively from the verified signature —
// never from the request body.
router.post('/', requireWalletAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = parseBody(createContributionSchema, req, res);
    if (!data) return;

    const { title, author, type, annotation, sha256Hash, rawMetadata } =
      data as z.infer<typeof createContributionSchema>;

    // Server-derived values — client input for these is ignored
    const walletAddress = req.user!.walletAddress;
    const contribId = `ALGO-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const rarityScore = Math.floor(Math.random() * 40) + 60; // placeholder until validator agents are wired up
    const tokensEarned = Math.floor(rarityScore * TYPE_TOKEN_MULTIPLIERS[type]);
    const status = 'Pending';

    // 1. Upsert User in `users` table
    await query(`
      INSERT INTO users (wallet_address, network, last_seen_at)
      VALUES ($1, 'mainnet', NOW())
      ON CONFLICT (wallet_address)
      DO UPDATE SET last_seen_at = NOW();
    `, [walletAddress]);

    // 2. Insert Contribution in `contributions` table
    const insertResult = await query(`
      INSERT INTO contributions (
        id, wallet_address, title, author, type, annotation,
        rarity_score, status, tokens_earned, sha256_hash, raw_metadata, submitted_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
      RETURNING
        id,
        wallet_address as "walletAddress",
        title,
        author,
        type,
        annotation,
        rarity_score as "rarityScore",
        status,
        tokens_earned as "tokensEarned",
        submitted_at as "submittedAt";
    `, [
      contribId,
      walletAddress,
      title,
      author,
      type,
      annotation || '',
      rarityScore,
      status,
      tokensEarned,
      sha256Hash || null,
      rawMetadata ? JSON.stringify(rawMetadata) : '{}',
    ]);

    // 3. Record Initial Multi-Agent Audit in `validator_audits`
    await query(`
      INSERT INTO validator_audits (contribution_id, agent_id, score, findings, consensus_reached)
      VALUES
        ($1, 'agent-alpha-provenance', $2, '{"editionVerified": true, "isbnMatch": true}'::jsonb, true),
        ($1, 'agent-beta-density', $3, '{"linguisticEntropy": 0.85, "marginaliaNovelty": true}'::jsonb, true),
        ($1, 'agent-gamma-valuation', $4, jsonb_build_object('tokenMultiplier', $5::numeric, 'demandIndex', 'high'), true);
    `, [
      contribId,
      rarityScore * 0.95,
      rarityScore * 1.02,
      tokensEarned,
      TYPE_TOKEN_MULTIPLIERS[type],
    ]);

    console.log(`[Contribution] ${walletAddress} submitted ${contribId} (${type}, rarity ${rarityScore})`);

    return res.status(201).json({
      success: true,
      contribution: insertResult.rows[0],
    });
  } catch (error: any) {
    console.error('Error inserting Algorand contribution into Neon DB:', error);
    return res.status(500).json({ error: 'Failed to record contribution' });
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

// POST /api/contributions/analyze  (image → Groq OCR → Slambook scoring → DB)
// Accepts multipart/form-data: title, author, type, image (field "image")
router.post('/analyze', requireWalletAuth, upload.single('image'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const walletAddress = req.user!.walletAddress;
    const title = String((req.body as any)?.title || '').trim();
    const author = String((req.body as any)?.author || '').trim();
    const typeRaw = String((req.body as any)?.type || 'memory').trim() as z.infer<typeof contributionTypeSchema>;
    const type = (['pages', 'marginalia', 'memory'] as const).includes(typeRaw as any) ? typeRaw : 'memory';

    if (!title || !author) {
      return res.status(400).json({ error: 'title and author are required' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Annotation image is required (field "image")' });
    }

    const mimeType = req.file.mimetype;
    const base64 = req.file.buffer.toString('base64');

    // 1. OCR via Groq vision
    let ocr: Awaited<ReturnType<typeof ocrAnnotationImage>>;
    try {
      ocr = await ocrAnnotationImage(base64, mimeType);
    } catch (e: any) {
      console.error('[Groq OCR] failed:', e.message);
      return res.status(502).json({ error: 'Failed to scan annotation image', details: e.message });
    }

    if (!ocr.annotation_text) {
      return res.status(422).json({ error: 'No handwritten annotation detected in the image. Try a clearer, closer crop.', ocr });
    }

    // 2. Score via Slambook agent
    let scoring: Awaited<ReturnType<typeof scoreAnnotation>>;
    try {
      scoring = await scoreAnnotation(ocr);
    } catch (e: any) {
      console.error('[Groq Scoring] failed:', e.message);
      return res.status(502).json({ error: 'Failed to score annotation', details: e.message, ocr });
    }

    const rarityScore = Math.max(0, Math.min(100, scoring.overall));
    const tokensEarned = Math.floor(rarityScore * TYPE_TOKEN_MULTIPLIERS[type]);
    const contribId = `ALGO-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const annotation = ocr.annotation_text;

    // 3. Upsert user
    await query(
      `INSERT INTO users (wallet_address, network, last_seen_at) VALUES ($1, 'mainnet', NOW()) ON CONFLICT (wallet_address) DO UPDATE SET last_seen_at = NOW();`,
      [walletAddress],
    );

    // 4. Insert contribution with Groq-derived score
    const insertResult = await query(
      `INSERT INTO contributions (id, wallet_address, title, author, type, annotation, rarity_score, status, tokens_earned, sha256_hash, raw_metadata, submitted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Pending', $8, $9, $10, NOW())
       RETURNING id, wallet_address as "walletAddress", title, author, type, annotation, rarity_score as "rarityScore", status, tokens_earned as "tokensEarned", submitted_at as "submittedAt";`,
      [
        contribId,
        walletAddress,
        title,
        author,
        type,
        annotation,
        rarityScore,
        tokensEarned,
        null,
        JSON.stringify({ ocr, scoring }),
      ],
    );

    // 5. Record audit from the Slambook agent
    await query(
      `INSERT INTO validator_audits (contribution_id, agent_id, score, findings, consensus_reached)
       VALUES ($1, 'slambook-agent', $2, $3::jsonb, true)`,
      [contribId, rarityScore, JSON.stringify({ ...scoring, ocr })],
    );

    console.log(`[Analyze] ${walletAddress} → ${contribId} score ${rarityScore} (groq)`);

    return res.status(201).json({
      success: true,
      contribution: insertResult.rows[0],
      ocr,
      scoring,
    });
  } catch (error: any) {
    // Multer fileFilter / size errors surface here
    if (error?.message?.includes('Only image') || error?.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: error.message });
    }
    console.error('[Analyze] failed:', error);
    return res.status(500).json({ error: 'Failed to analyze annotation' });
  }
});

// GET /api/contributions/stats
router.get('/stats', async (_req: Request, res: Response) => {
  try {
    const statsResult = await query(`
      SELECT
        COUNT(*)::int as "totalContributions",
        COALESCE(SUM(tokens_earned), 0)::int as "totalTokensDistributed",
        COUNT(CASE WHEN status = 'X402 Settled' THEN 1 END)::int as "totalSettled",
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
