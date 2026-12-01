import { Router, type Request, type Response } from 'express';
import { applyScorerResult, verifySignature, type ScorerResult } from '../services/scorer';

const router = Router();

/**
 * POST /api/internal/score-callback
 * Called by the scorer Space when a job finishes. Body signed with
 * X-Scorer-Signature = hex HMAC-SHA256(SCORER_SECRET, raw body).
 */
router.post('/score-callback', async (req: Request & { rawBody?: Buffer }, res: Response) => {
  if (!verifySignature(req.rawBody, req.header('X-Scorer-Signature'))) {
    return res.status(401).json({ error: 'Bad signature' });
  }
  const result = req.body as ScorerResult;
  if (!result?.contributionId || typeof result.contributionId !== 'string') {
    return res.status(400).json({ error: 'contributionId is required' });
  }
  try {
    const outcome = await applyScorerResult(result);
    return res.json({ ok: true, ...outcome });
  } catch (err) {
    console.error('[score-callback] failed:', err);
    return res.status(500).json({ error: 'Failed to apply score' });
  }
});

export default router;
