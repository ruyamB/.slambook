import type { ContributionType } from '../reward.js';
import { computeOverall, type DimensionScores } from '../rubric.js';
import type { VisualFeatures } from './features.js';
import trained from './scorer-weights.json' with { type: 'json' };

/**
 * Turns measured features into the six visual marks, flags, and a 0–100 score.
 *
 * Until enough reviewed pages exist, the score comes from the hand-tuned marks
 * below. Once `npm run train:scorer` has written a model into scorer-weights.json,
 * the overall score comes from that model (fitted on reviewers' decisions); the
 * marks stay as the human-readable breakdown either way.
 */

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const pct = (v: number) => `${(v * 100).toFixed(v < 0.01 ? 2 : 1)}%`;
const mark = (v: number) => Math.round(clamp(v) * 100) / 10; // 0–10, one decimal

/**
 * Calibrated on 61 rated photos (calibration/ratings*.csv, npm run eval:scorer).
 * Floors: print the engine cannot place (curled lines, ornaments, stamps) leaves some
 * "hand ink" on clean pages too; they sit around the clean pages' median.
 * Full marks: about the 90th percentile of annotated pages.
 */
const HAND_FLOOR = 0.01;
const MARGIN_FLOOR = 0.008;
const HAND_FULL = 0.1;
const MARGIN_FULL = 0.07;
const SPREAD_FLOOR = 0.3;
const SPREAD_FULL = 0.6;

export const MODEL_HAND_TUNED = 'visual-v1 (hand-tuned)';

export interface VisualScore {
  overall: number;
  model: string;
  dimensions: DimensionScores;
  flags: string[];
}

export function visualMarks(f: VisualFeatures): DimensionScores {
  const hand = Math.max(0, f.handInk - HAND_FLOOR);
  const margin = Math.max(0, f.marginInk - MARGIN_FLOOR);
  const handPresent = clamp(hand / 0.01);
  const layers = f.colourFamilies + (f.faintInk > 0.001 ? 1 : 0) + (f.darkHandShare > 0.5 && hand > 0.002 ? 1 : 0);
  const spreadOver = Math.max(0, f.spread - SPREAD_FLOOR);

  return {
    handwriting: {
      score: mark(Math.sqrt(clamp(hand / HAND_FULL))),
      reason: `${pct(f.handInk)} of the page is handwriting or marks`,
    },
    effort: {
      score: mark(0.6 * clamp(hand / HAND_FULL) ** 0.6 + 0.4 * clamp(spreadOver / SPREAD_FULL)),
      reason: `marks reach ${pct(f.spread)} of the page`,
    },
    margins: {
      score: mark(clamp(margin / MARGIN_FULL) ** 0.6),
      reason: f.textBlock ? `${pct(f.marginInk)} of the margins carry ink` : 'no printed block found; the whole page counts as margin',
    },
    visualCharacter: {
      score: mark(handPresent * Math.min(1, (2.5 * f.colourFamilies + 1.5 * Math.min(f.underlines, 4) + 8 * (spreadOver / SPREAD_FULL)) / 10)),
      reason: `${f.colourFamilies} pen colour${f.colourFamilies === 1 ? '' : 's'}, ${f.underlines} underline${f.underlines === 1 ? '' : 's'}`,
    },
    temporalDepth: {
      score: mark(handPresent * (0.5 * f.yellowing + 0.5 * clamp((layers - 1) / 2))),
      reason: `paper warmth ${pct(f.yellowing)}, ${layers} kind${layers === 1 ? '' : 's'} of marking`,
    },
    photoQuality: {
      score: mark(f.photoQuality),
      reason: `sharpness ${pct(f.sharpness)}, exposure ${pct(f.exposure)}${f.glare > 0.01 ? `, glare ${pct(f.glare)}` : ''}`,
    },
  };
}

export function visualFlags(f: VisualFeatures): string[] {
  // No printed text lines: a person, a logo, a wall. Nothing else is judged.
  if (!f.isPage) return ['not_a_page'];
  const flags: string[] = [];
  const hand = Math.max(0, f.handInk - HAND_FLOOR);
  if (hand < 0.001) {
    flags.push('no_handwriting');
    if (f.printRegularity > 0.4 && f.inkCoverage > 0.02) flags.push('printed_only');
  }
  if (f.photoQuality < 0.45) flags.push('poor_photo');
  // Few print lines found (tight crop, steep angle): print and pen are harder to tell apart.
  if (f.photoQuality < 0.6 || f.printLines < 6) flags.push('low_confidence');
  return flags;
}

// ── trained model (optional) ─────────────────────────────

/** The inputs the trained model sees. Keep in sync with scripts/train-scorer.ts. */
export const MODEL_FEATURES = [
  'handInk', 'marginInk', 'colourInk', 'colourFamilies', 'faintInk', 'underlines', 'spread',
  'printRegularity', 'darkHandShare', 'yellowing', 'photoQuality', 'inkCoverage',
  'isMarginalia', 'isMemory',
] as const;
export type ModelFeature = (typeof MODEL_FEATURES)[number];

export interface TrainedModel {
  features: ModelFeature[];
  mean: number[];
  std: number[];
  weights: number[];
  intercept: number;
}

export function featureVector(f: VisualFeatures, type: ContributionType): Record<ModelFeature, number> {
  return {
    handInk: f.handInk, marginInk: f.marginInk, colourInk: f.colourInk, colourFamilies: f.colourFamilies,
    faintInk: f.faintInk, underlines: Math.min(f.underlines, 6), spread: f.spread, printRegularity: f.printRegularity,
    darkHandShare: f.darkHandShare, yellowing: f.yellowing, photoQuality: f.photoQuality, inkCoverage: f.inkCoverage,
    isMarginalia: type === 'marginalia' ? 1 : 0, isMemory: type === 'memory' ? 1 : 0,
  };
}

export function predict(model: TrainedModel, f: VisualFeatures, type: ContributionType): number {
  const x = featureVector(f, type);
  let y = model.intercept;
  model.features.forEach((name, i) => {
    y += model.weights[i] * ((x[name] - model.mean[i]) / (model.std[i] || 1));
  });
  return Math.round(clamp(y, 0, 100));
}

interface WeightsFile { version: number; trainedAt: string | null; examples: number; model: TrainedModel | null }
const weightsFile = trained as WeightsFile;

export function scoreFeatures(f: VisualFeatures, type: ContributionType, weights: WeightsFile = weightsFile): VisualScore {
  const dimensions = visualMarks(f);
  const flags = visualFlags(f);
  if (!f.isPage) return { overall: 0, model: weights.model ? 'visual-trained' : MODEL_HAND_TUNED, dimensions, flags };
  if (weights.model) {
    return { overall: predict(weights.model, f, type), model: `visual-trained (${weights.examples} reviewed pages, ${weights.trainedAt})`, dimensions, flags };
  }
  return { overall: computeOverall(dimensions, type).overall, model: MODEL_HAND_TUNED, dimensions, flags };
}
