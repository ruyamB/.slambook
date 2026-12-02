import { describe, expect, it, beforeAll } from 'vitest';
import sharp from 'sharp';
import { extractFeatures, perceptualHash, type VisualFeatures } from '../services/vision/features';
import { scoreFeatures, featureVector } from '../services/vision/score';
import { phashDistance, isPossibleDuplicate, DUPLICATE_PHASH_DISTANCE } from '../services/rubric';
import { fit, predictInputs, crossValidate, type Example } from '../../scripts/train-scorer';

/** A synthetic photo of a printed page: cream paper on a dark table, 22 lines of "type". */
function pageSvg(extra = '', paper = '#efe8d6'): string {
  const lines = Array.from({ length: 22 }, (_, i) => {
    const y = 160 + i * 26;
    // words: short dark blocks with gaps, so rows look like print
    return Array.from({ length: 9 }, (_, w) => `<rect x="${170 + w * 52}" y="${y}" width="${38 + ((i + w) % 3) * 5}" height="11" fill="#222"/>`).join('');
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000">
    <rect width="800" height="1000" fill="#3a3027"/>
    <rect x="30" y="20" width="740" height="960" fill="${paper}"/>
    ${lines}${extra}</svg>`;
}

const MARGIN_NOTES = `
  <g fill="none" stroke="#1d3fb5" stroke-width="3" stroke-linecap="round">
    ${Array.from({ length: 7 }, (_, i) => `<path d="M60 ${220 + i * 60} q 12 -18 24 0 t 24 0 t 24 0 t 24 0"/>`).join('')}
    <path d="M168 300 L 640 300"/>
    <path d="M168 404 L 600 404"/>
  </g>
  <g fill="none" stroke="#b3202e" stroke-width="3">
    <path d="M300 820 q 14 -20 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0"/>
    <circle cx="690" cy="860" r="40"/>
  </g>`;

const render = (svg: string) => sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();

describe('visual classifier', () => {
  let printed: VisualFeatures;
  let annotated: VisualFeatures;
  let annotatedBytes: Buffer;
  beforeAll(async () => {
    printed = await extractFeatures(await render(pageSvg()));
    annotatedBytes = await render(pageSvg(MARGIN_NOTES));
    annotated = await extractFeatures(annotatedBytes);
  });

  it('finds the printed block and ignores the table around the page', () => {
    expect(printed.textBlock).not.toBeNull();
    expect(printed.printRegularity).toBeGreaterThan(0.4);
    expect(printed.colourFamilies).toBe(0);
  });

  it('scores a printed-only page near zero and flags it', () => {
    const s = scoreFeatures(printed, 'marginalia', { version: 1, trainedAt: null, examples: 0, model: null });
    expect(s.overall).toBeLessThan(10);
    expect(s.flags).toContain('no_handwriting');
    expect(s.flags).toContain('printed_only');
  });

  it('sees pen marks: colours, margins, underlines', () => {
    expect(annotated.colourFamilies).toBeGreaterThanOrEqual(2);
    expect(annotated.marginInk).toBeGreaterThan(printed.marginInk);
    expect(annotated.underlines).toBeGreaterThanOrEqual(2);
  });

  it('scores the annotated page well above the printed one', () => {
    const none = { version: 1, trainedAt: null, examples: 0, model: null };
    const a = scoreFeatures(annotated, 'marginalia', none);
    expect(a.overall).toBeGreaterThan(35);
    expect(a.flags).not.toContain('no_handwriting');
    for (const d of Object.values(a.dimensions)) expect(d?.reason).toBeTruthy();
  });

  it('gives near-identical photos a near-identical perceptual hash', async () => {
    const again = await sharp(annotatedBytes).resize(700).modulate({ brightness: 1.05 }).jpeg({ quality: 70 }).toBuffer();
    const d = phashDistance(await perceptualHash(annotatedBytes), await perceptualHash(again));
    expect(d).toBeLessThanOrEqual(DUPLICATE_PHASH_DISTANCE);
  });

  it('does not call different readers\' notes on the same printed page duplicates', async () => {
    // Same edition, same page, a second reader: notes in other places and colours.
    const OTHER_NOTES = `
      <g fill="none" stroke="#1d3fb5" stroke-width="3" stroke-linecap="round">
        ${Array.from({ length: 7 }, (_, i) => `<path d="M680 ${250 + i * 60} q 12 -18 24 0 t 24 0 t 24 0"/>`).join('')}
        <path d="M168 508 L 600 508"/>
        <path d="M168 664 L 560 664"/>
      </g>
      <g fill="none" stroke="#b3202e" stroke-width="3">
        <path d="M200 120 q 14 -20 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0"/>
        <circle cx="110" cy="860" r="40"/>
      </g>`;
    const other = await extractFeatures(await render(pageSvg(OTHER_NOTES)));
    expect(isPossibleDuplicate(annotated, other)).toBe(false);
  });

  it('a matching page hash is not enough: where and how much handwriting must match too', () => {
    // Real photos of one edition can share a page hash (the print dominates it):
    // the bundled printed and annotated samples differ by just 6 bits.
    const page = 'bd7dd09dc2864187';
    expect(phashDistance(page, 'bc7dd0bd82864996')).toBe(DUPLICATE_PHASH_DISTANCE);
    const left = 'f'.repeat(8) + '0'.repeat(8); // notes down the left margin, 16 rows
    const right = '0'.repeat(8) + 'f'.repeat(8); // notes down the right margin
    const notesLeft = left.repeat(4), notesRight = right.repeat(4);
    expect(isPossibleDuplicate({ phash: page, handPrint: notesLeft, handInk: 0.013 }, { phash: page, handPrint: notesRight, handInk: 0.013 })).toBe(false);
    expect(isPossibleDuplicate({ phash: page, handPrint: notesLeft, handInk: 0.013 }, { phash: page, handPrint: notesLeft, handInk: 0.005 })).toBe(false);
    expect(isPossibleDuplicate({ phash: page, handPrint: notesLeft, handInk: 0.013 }, { phash: page, handPrint: notesLeft, handInk: 0.012 })).toBe(true);
  });

  it('still catches the same annotated photo sent again (re-encoded, resized, brighter)', async () => {
    const again = await extractFeatures(await sharp(annotatedBytes).resize(700).modulate({ brightness: 1.06 }).jpeg({ quality: 70 }).toBuffer());
    expect(annotated.handPrint).not.toBeNull();
    expect(isPossibleDuplicate(annotated, again)).toBe(true);
  });

  it('never fingerprints a page without handwriting', () => {
    expect(printed.handPrint).toBeNull();
    expect(isPossibleDuplicate(printed, annotated)).toBe(false);
  });

  it('uses a trained model when one is present', () => {
    const model = { features: ['handInk'] as never, mean: [0], std: [1], weights: [1000], intercept: 10 };
    const s = scoreFeatures(annotated, 'pages', { version: 1, trainedAt: '2026-12-02', examples: 40, model });
    expect(s.model).toContain('trained');
    expect(s.overall).toBe(Math.round(Math.min(100, 10 + 1000 * annotated.handInk)));
  });
});

describe('train-scorer', () => {
  // Reviewers who pay ~4000 points per unit of hand ink, plus noise.
  const base = featureVector({
    handInk: 0, marginInk: 0, colourInk: 0, colourFamilies: 0, faintInk: 0, underlines: 0, spread: 0, printRegularity: 0.7,
    darkHandShare: 0, yellowing: 0.2, photoQuality: 1, inkCoverage: 0.06,
  } as VisualFeatures, 'pages');
  const examples: Example[] = Array.from({ length: 60 }, (_, i) => {
    const hand = (i % 20) / 1000;
    const final = Math.round(Math.min(100, 8 + 4000 * hand + ((i * 7) % 5) - 2));
    return { type: 'pages', inputs: { ...base, handInk: hand, spread: hand * 10 }, ai_score: 50, final_score: final + 5, meaning_adjust: 5, decision: 'approved' };
  });

  it('learns the reviewers\' visual scores (final minus meaning)', () => {
    const m = fit(examples);
    expect(Math.abs(predictInputs(m, { ...base, handInk: 0.01, spread: 0.1 }) - 48)).toBeLessThanOrEqual(5);
    expect(predictInputs(m, { ...base, handInk: 0, spread: 0 })).toBeLessThanOrEqual(14);
  });

  it('cross-validates better than a constant scorer', () => {
    const cv = crossValidate(examples);
    expect(cv.modelMae).toBeLessThan(5);
    expect(cv.currentMae).toBeGreaterThan(cv.modelMae);
  });
});
