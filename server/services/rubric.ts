import type { ContributionType } from './reward';

/** Dimensions the open vision model rates 0–10 (see scorer-space/rubric.py). */
export const DIMENSIONS = [
  'dialogue',
  'insight',
  'presence',
  'specificity',
  'temporalDepth',
  'visualCharacter',
  'effort',
  'legibility',
] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type DimensionScores = Partial<Record<Dimension, { score: number | null; reason?: string | null }>>;

type Weighted = Exclude<Dimension, 'legibility'>;

/**
 * What each kind of upload is valued for. Each row sums to 1.
 * Legibility is not a weight: it scales confidence (see computeOverall).
 */
export const TYPE_WEIGHTS: Record<ContributionType, Record<Weighted, number>> = {
  // A whole annotated page: the visible effort and character of the marks.
  pages: { dialogue: 0.15, insight: 0.1, presence: 0.1, specificity: 0.1, temporalDepth: 0.1, visualCharacter: 0.2, effort: 0.25 },
  // Notes in the margin: arguing with the book and having ideas.
  marginalia: { dialogue: 0.3, insight: 0.25, presence: 0.1, specificity: 0.1, temporalDepth: 0.1, visualCharacter: 0.05, effort: 0.1 },
  // Inscriptions and keepsake notes: a person, a time, a place.
  memory: { dialogue: 0.05, insight: 0.1, presence: 0.3, specificity: 0.25, temporalDepth: 0.2, visualCharacter: 0.05, effort: 0.05 },
};

export interface OverallScore {
  overall: number;
  /** Dimensions the model failed to rate; their weight was spread over the rest. */
  missing: Weighted[];
}

/**
 * overall (0–100) = Σ weight × score × 10 over rated dimensions (re-normalised),
 * then × (0.85 + 0.15 × legibility/10) so hard-to-read pages lose at most 15%.
 */
export function computeOverall(dims: DimensionScores, type: ContributionType): OverallScore {
  const weights = TYPE_WEIGHTS[type];
  let sum = 0;
  let weightUsed = 0;
  const missing: Weighted[] = [];
  for (const [name, w] of Object.entries(weights) as [Weighted, number][]) {
    const s = dims[name]?.score;
    if (typeof s !== 'number' || !Number.isFinite(s)) {
      missing.push(name);
      continue;
    }
    sum += w * Math.max(0, Math.min(10, s));
    weightUsed += w;
  }
  if (weightUsed === 0) return { overall: 0, missing };

  const base = (sum / weightUsed) * 10;
  const legibility = dims.legibility?.score;
  const factor = typeof legibility === 'number' ? 0.85 + 0.15 * Math.max(0, Math.min(10, legibility)) / 10 : 1;
  return { overall: Math.round(Math.max(0, Math.min(100, base * factor))), missing };
}

/** Hamming distance between two hex perceptual hashes; Infinity when not comparable. */
export function phashDistance(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return Infinity;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

/** Near-identical photos of the same page (64-bit hash). */
export const DUPLICATE_PHASH_DISTANCE = 6;
