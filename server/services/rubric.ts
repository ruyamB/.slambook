import type { ContributionType } from './reward.js';

/**
 * The marks the visual classifier measures from the photo, each 0–10
 * (see server/services/vision/score.ts). What the marks mean (talking back to
 * the text, insight, a person coming through) can't be measured from pixels:
 * the reviewer adds that as a separate "meaning" adjustment of −20…+20.
 */
export const DIMENSIONS = [
  'handwriting',
  'effort',
  'margins',
  'visualCharacter',
  'temporalDepth',
  'photoQuality',
] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type DimensionScores = Partial<Record<Dimension, { score: number | null; reason?: string | null }>>;

type Weighted = Exclude<Dimension, 'photoQuality'>;

/**
 * What each kind of upload is valued for. Each row sums to 1. Effort is capped
 * at 30% so covering a page in scribble can't buy a high score on its own.
 * Photo quality is not a weight: it scales confidence (see computeOverall).
 */
export const TYPE_WEIGHTS: Record<ContributionType, Record<Weighted, number>> = {
  // A whole annotated page: how much is marked and how it looks.
  pages: { handwriting: 0.25, effort: 0.3, margins: 0.15, visualCharacter: 0.2, temporalDepth: 0.1 },
  // Notes in the margin: real handwriting, out in the margins.
  marginalia: { handwriting: 0.3, effort: 0.2, margins: 0.3, visualCharacter: 0.1, temporalDepth: 0.1 },
  // Inscriptions and keepsake notes: handwriting with age and layers.
  memory: { handwriting: 0.35, effort: 0.1, margins: 0.1, visualCharacter: 0.1, temporalDepth: 0.35 },
};

/** The most the reviewer's meaning adjustment can add or remove. */
export const MEANING_RANGE = 20;

export interface OverallScore {
  overall: number;
  /** Marks that could not be measured; their weight was spread over the rest. */
  missing: Weighted[];
}

/**
 * overall (0–100) = Σ weight × mark × 10 over measured marks (re-normalised),
 * then × (0.85 + 0.15 × photoQuality/10) so a poor photo loses at most 15%.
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
  const quality = dims.photoQuality?.score;
  const factor = typeof quality === 'number' ? 0.85 + 0.15 * Math.max(0, Math.min(10, quality)) / 10 : 1;
  return { overall: Math.round(Math.max(0, Math.min(100, base * factor))), missing };
}

/** The final score: the (possibly adjusted) measured score plus the reviewer's meaning adjustment. */
export function applyMeaning(visualScore: number, meaning: number): number {
  const m = Math.max(-MEANING_RANGE, Math.min(MEANING_RANGE, Math.round(meaning)));
  return Math.max(0, Math.min(100, Math.round(visualScore) + m));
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
/** Same layout of handwriting (cosine similarity of the hand-ink prints, 0–1). */
export const DUPLICATE_HAND_SIMILARITY = 0.6;
/** Same amount of handwriting (smaller ÷ larger hand-ink share). */
export const DUPLICATE_HAND_AMOUNT_RATIO = 0.7;

export interface PageHashes {
  phash: string | null;
  /** Hand-ink layout print (features.ts), null when there is too little handwriting. */
  handPrint: string | null;
  handInk: number;
}

/** Cosine similarity of two hand-ink prints (1 = same layout of handwriting). */
export function handPrintSimilarity(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = parseInt(a[i], 16), y = parseInt(b[i], 16);
    dot += x * y; na += x * x; nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * The same contribution, photographed again: the page looks the same AND the
 * handwriting sits in the same places AND there is about as much of it. The page
 * hash alone is dominated by the print, so two readers' different notes on the
 * same edition would match it; the handwriting checks keep those apart. Measured
 * on the bundled sample: re-encoded/resized/re-exposed copies score 0.73–0.99
 * layout similarity, another reader's notes on the same page 0.41.
 * Pages with too little handwriting to fingerprint are never called duplicates.
 */
export function isPossibleDuplicate(a: PageHashes, b: PageHashes): boolean {
  if (!a.phash || !b.phash || !a.handPrint || !b.handPrint) return false;
  if (phashDistance(a.phash, b.phash) > DUPLICATE_PHASH_DISTANCE) return false;
  const ratio = Math.min(a.handInk, b.handInk) / Math.max(a.handInk, b.handInk, 1e-9);
  return ratio >= DUPLICATE_HAND_AMOUNT_RATIO && handPrintSimilarity(a.handPrint, b.handPrint) >= DUPLICATE_HAND_SIMILARITY;
}
