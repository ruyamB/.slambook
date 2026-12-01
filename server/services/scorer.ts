import crypto from 'crypto';
import { query } from '../db/index';
import { publicApiBaseUrl } from '../config/chain';
import type { ContributionType } from './reward';
import { computeOverall, phashDistance, DUPLICATE_PHASH_DISTANCE, type DimensionScores } from './rubric';

/**
 * Client for the Slambook scorer: an open Hugging Face vision model running in
 * our own HF Space (scorer-space/). No third-party API keys; the shared secret
 * is ours. Jobs are async: the Space calls back /api/internal/score-callback.
 */

export interface ScorerResult {
  jobId: string;
  contributionId: string;
  model: string;
  transcript: string;
  description: string;
  dimensions: DimensionScores;
  signals: { inkCoverage: number; handwritingRegions: number; phash: string } | null;
  flags: string[];
  durationMs: number;
  error?: string;
}

function scorerSecret(): string {
  const s = process.env.SCORER_SECRET;
  if (!s) throw new Error('SCORER_SECRET is not configured');
  return s;
}

export function signBody(body: Buffer | string): string {
  return crypto.createHmac('sha256', scorerSecret()).update(body).digest('hex');
}

export function verifySignature(rawBody: Buffer | undefined, signature: string | undefined): boolean {
  if (!rawBody || !signature || !process.env.SCORER_SECRET) return false;
  const expected = Buffer.from(signBody(rawBody), 'hex');
  const given = Buffer.from(signature, 'hex');
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/**
 * Sends a scoring job to the Space. Returns quickly (the Space answers 202).
 * A sleeping Space can take ~1 min to wake: on timeout the row stays in
 * `Scoring` with an error, and the admin can press Re-score.
 */
export async function dispatchScoring(contributionId: string): Promise<{ ok: boolean; error?: string }> {
  const scorerUrl = process.env.SCORER_URL?.replace(/\/$/, '');
  const r = await query(
    `SELECT c.type, i.mime_type, i.bytes FROM contributions c
       JOIN contribution_images i ON i.contribution_id = c.id WHERE c.id = $1`,
    [contributionId],
  );
  if (r.rowCount === 0) return { ok: false, error: 'No image stored for this contribution' };

  const jobId = `${contributionId}:${Date.now().toString(36)}`;
  await query(
    `UPDATE contributions SET scoring_attempts = scoring_attempts + 1, scoring_error = NULL, updated_at = NOW() WHERE id = $1`,
    [contributionId],
  );

  const fail = async (error: string) => {
    await query(`UPDATE contributions SET scoring_error = $2 WHERE id = $1`, [contributionId, error.slice(0, 500)]);
    return { ok: false, error };
  };
  if (!scorerUrl) return fail('SCORER_URL is not configured');

  try {
    const res = await fetch(`${scorerUrl}/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Scorer-Secret': scorerSecret() },
      body: JSON.stringify({
        jobId,
        contributionId,
        type: r.rows[0].type,
        imageBase64: Buffer.from(r.rows[0].bytes).toString('base64'),
        callbackUrl: `${publicApiBaseUrl()}/api/internal/score-callback`,
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return fail(`Scorer answered HTTP ${res.status}`);
    return { ok: true };
  } catch (err) {
    return fail(`Scorer unreachable (it may be waking up): ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Applies a scorer result: computes the weighted score, adds duplicate flags, moves to In Review. */
export async function applyScorerResult(result: ScorerResult): Promise<{ applied: boolean; reason?: string }> {
  const r = await query(`SELECT id, type, status, wallet_address FROM contributions WHERE id = $1`, [result.contributionId]);
  if (r.rowCount === 0) return { applied: false, reason: 'unknown contribution' };
  const row = r.rows[0];
  if (row.status !== 'Scoring') return { applied: false, reason: `already ${row.status}` };

  if (result.error) {
    await query(`UPDATE contributions SET scoring_error = $2, updated_at = NOW() WHERE id = $1`, [row.id, result.error.slice(0, 500)]);
    return { applied: false, reason: 'scorer error' };
  }

  const flags = new Set(result.flags ?? []);
  const { overall, missing } = computeOverall(result.dimensions ?? {}, row.type as ContributionType);
  if (missing.length) flags.add('low_confidence');

  const phash = result.signals?.phash ?? null;
  let duplicateOf: string | null = null;
  if (phash) {
    const others = await query(
      `SELECT id, image_phash FROM contributions WHERE image_phash IS NOT NULL AND id <> $1 AND status <> 'Rejected'`,
      [row.id],
    );
    const match = others.rows.find((o) => phashDistance(o.image_phash, phash) <= DUPLICATE_PHASH_DISTANCE);
    if (match) {
      flags.add('possible_duplicate');
      duplicateOf = match.id;
    }
  }

  const aiScoring = {
    model: result.model,
    transcript: result.transcript,
    description: result.description,
    dimensions: result.dimensions,
    signals: result.signals,
    flags: [...flags].sort(),
    duplicateOf,
    durationMs: result.durationMs,
  };

  await query(
    `UPDATE contributions
        SET status = 'In Review', ai_score = $2, rarity_score = $2, ai_scoring = $3::jsonb,
            annotation = $4, image_phash = $5, scoring_error = NULL, updated_at = NOW()
      WHERE id = $1 AND status = 'Scoring'`,
    [row.id, overall, JSON.stringify(aiScoring), (result.transcript || '').slice(0, 4000), phash],
  );
  await query(
    `INSERT INTO validator_audits (contribution_id, agent_id, score, findings, consensus_reached)
     VALUES ($1, $2, $3, $4::jsonb, true)`,
    [row.id, `scorer:${result.model}`.slice(0, 50), overall, JSON.stringify(aiScoring)],
  );
  return { applied: true };
}
