import { query } from '../db/index.js';
import type { ContributionType } from './reward.js';
import { isPossibleDuplicate } from './rubric.js';
import { extractFeatures } from './vision/features.js';
import { featureVector, scoreFeatures } from './vision/score.js';

/**
 * Scores a stored photo in-process with the visual classifier (no AI model,
 * no external service), adds duplicate flags, and moves the page to In Review.
 * Runs at upload and on Re-score. On failure the page stays in Scoring with an error.
 */
export async function scoreContribution(contributionId: string): Promise<{ ok: boolean; score?: number; error?: string }> {
  const r = await query(
    `SELECT c.id, c.type, c.status, i.bytes FROM contributions c
       JOIN contribution_images i ON i.contribution_id = c.id WHERE c.id = $1`,
    [contributionId],
  );
  if (r.rowCount === 0) return { ok: false, error: 'No image stored for this contribution' };
  const row = r.rows[0];
  if (row.status !== 'Scoring') return { ok: false, error: `Already ${row.status}` };

  await query(`UPDATE contributions SET scoring_attempts = scoring_attempts + 1, scoring_error = NULL WHERE id = $1`, [row.id]);
  const started = Date.now();
  try {
    const type = row.type as ContributionType;
    const features = await extractFeatures(Buffer.from(row.bytes));
    const scored = scoreFeatures(features, type);

    const flags = new Set(scored.flags);
    let duplicateOf: string | null = null;
    const others = await query(
      `SELECT id, image_phash, hand_print, (ai_scoring->'features'->>'handInk')::float AS hand_ink FROM contributions
        WHERE image_phash IS NOT NULL AND hand_print IS NOT NULL AND id <> $1 AND status <> 'Rejected'`,
      [row.id],
    );
    const mine = { phash: features.phash, handPrint: features.handPrint, handInk: features.handInk };
    const match = others.rows.find((o) => isPossibleDuplicate(mine, { phash: o.image_phash, handPrint: o.hand_print, handInk: Number(o.hand_ink ?? 0) }));
    if (match) {
      flags.add('possible_duplicate');
      duplicateOf = match.id;
    }

    const aiScoring = {
      model: scored.model,
      dimensions: scored.dimensions,
      features,
      modelInputs: featureVector(features, type),
      flags: [...flags].sort(),
      duplicateOf,
      durationMs: Date.now() - started,
    };
    await query(
      `UPDATE contributions
          SET status = 'In Review', ai_score = $2, rarity_score = $2, ai_scoring = $3::jsonb,
              image_phash = $4, hand_print = $5, scoring_error = NULL, updated_at = NOW()
        WHERE id = $1 AND status = 'Scoring'`,
      [row.id, scored.overall, JSON.stringify(aiScoring), features.phash, features.handPrint],
    );
    await query(
      `INSERT INTO validator_audits (contribution_id, agent_id, score, findings, consensus_reached)
       VALUES ($1, $2, $3, $4::jsonb, true)`,
      [row.id, `classifier:${scored.model}`.slice(0, 50), scored.overall, JSON.stringify(aiScoring)],
    );
    return { ok: true, score: scored.overall };
  } catch (err) {
    const error = `Could not read this photo: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
    await query(`UPDATE contributions SET scoring_error = $2, updated_at = NOW() WHERE id = $1`, [row.id, error]);
    return { ok: false, error };
  }
}

/**
 * Logs a reviewer's decision as a training example for scripts/train-scorer.ts.
 * The target is the visual part of the decision: final score minus the meaning
 * adjustment for approvals, 0 for rejections (weighted lower by the trainer).
 */
export async function recordTrainingExample(
  contributionId: string,
  decision: 'approved' | 'rejected',
  finalScore: number | null,
  meaningAdjust: number,
): Promise<void> {
  await query(
    `INSERT INTO scorer_training_examples (contribution_id, type, inputs, model, ai_score, final_score, meaning_adjust, decision)
     SELECT c.id, c.type, c.ai_scoring->'modelInputs', c.ai_scoring->>'model', c.ai_score, $2, $3, $4
       FROM contributions c WHERE c.id = $1 AND c.ai_scoring ? 'modelInputs'
     ON CONFLICT (contribution_id) DO UPDATE
       SET final_score = EXCLUDED.final_score, meaning_adjust = EXCLUDED.meaning_adjust,
           decision = EXCLUDED.decision, created_at = NOW()`,
    [contributionId, finalScore, meaningAdjust, decision],
  );
}
