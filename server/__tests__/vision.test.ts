import { describe, expect, it, beforeAll } from 'vitest';
import sharp from 'sharp';
import { extractFeatures, perceptualHash, type VisualFeatures } from '../services/vision/features';
import { scoreFeatures, featureVector } from '../services/vision/score';
import { phashDistance, isPossibleDuplicate, DUPLICATE_PHASH_DISTANCE } from '../services/rubric';
import { fit, predictInputs, crossValidate, type Example } from '../../scripts/train-scorer';

const WORDS = 'the reader turned each page slowly and found that every line held a small surprise waiting for someone patient enough to notice it'.split(' ');

/** A synthetic photo of a printed page: cream paper on a dark table, 22 lines of serif type. */
function pageSvg(extra = '', paper = '#efe8d6'): string {
  const lines = Array.from({ length: 22 }, (_, i) => {
    const words = Array.from({ length: 8 }, (_, w) => WORDS[(i * 5 + w) % WORDS.length]).join(' ');
    return `<text x="170" y="${170 + i * 26}" font-family="Georgia, 'Times New Roman', serif" font-size="17" fill="#222">${words}</text>`;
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

  it('scores a heavily annotated page well above the printed one', async () => {
    const none = { version: 1, trainedAt: null, examples: 0, model: null };
    // Both margins and the foot filled with notes in two pens, plus underlining.
    const HEAVY = `${MARGIN_NOTES}
      <g fill="none" stroke="#1d3fb5" stroke-width="3" stroke-linecap="round">
        ${Array.from({ length: 12 }, (_, i) => `<path d="M40 ${180 + i * 40} q 10 -16 20 0 t 20 0 t 20 0 t 20 0 t 20 0"/>`).join('')}
        ${Array.from({ length: 12 }, (_, i) => `<path d="M650 ${180 + i * 40} q 10 -16 20 0 t 20 0 t 20 0 t 20 0 t 20 0"/>`).join('')}
      </g>
      <g fill="none" stroke="#b3202e" stroke-width="3">
        ${Array.from({ length: 4 }, (_, i) => `<path d="M90 ${780 + i * 40} q 14 -20 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0 t 28 0"/>`).join('')}
        ${[196, 248, 352, 456].map((y) => `<path d="M168 ${y + 4} L 600 ${y + 4}"/>`).join('')}
      </g>`;
    const heavy = await extractFeatures(await render(pageSvg(HEAVY)));
    const a = scoreFeatures(heavy, 'marginalia', none);
    expect(a.overall).toBeGreaterThan(35);
    expect(a.overall).toBeGreaterThan(scoreFeatures(printed, 'marginalia', none).overall + 30);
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

  it('reads a page photographed at an angle', async () => {
    const tilted = await sharp(await render(pageSvg())).rotate(18, { background: '#3a3027' }).jpeg({ quality: 88 }).toBuffer();
    const f = await extractFeatures(tilted);
    expect(f.isPage).toBe(true);
    expect(f.printLines).toBeGreaterThanOrEqual(10);
    expect(scoreFeatures(f, 'marginalia', { version: 1, trainedAt: null, examples: 0, model: null }).flags).toContain('no_handwriting');
  });

  it('does not count a two-page spread\'s gutter as handwriting', async () => {
    const column = (x: number) => Array.from({ length: 22 }, (_, i) =>
      `<text x="${x}" y="${120 + i * 34}" font-family="Georgia, serif" font-size="19" fill="#222">${Array.from({ length: 5 }, (_, w) => WORDS[(i * 3 + w) % WORDS.length]).join(' ')}</text>`).join('');
    const spread = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="900"><rect width="1000" height="900" fill="#3a3027"/>
      <rect x="20" y="20" width="960" height="860" fill="#efe8d6"/>
      <rect x="494" y="20" width="12" height="860" fill="#8a8274"/>
      ${column(60)}${column(560)}</svg>`;
    const f = await extractFeatures(await render(spread));
    expect(f.isPage).toBe(true);
    const s = scoreFeatures(f, 'marginalia', { version: 1, trainedAt: null, examples: 0, model: null });
    expect(s.overall).toBeLessThan(10);
    expect(s.flags).toContain('no_handwriting');
  });

  it('scores a photo with no printed lines as not a page', async () => {
    const photo = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000">
      <defs><radialGradient id="g"><stop offset="0" stop-color="#d9b38c"/><stop offset="1" stop-color="#3b4a5c"/></radialGradient></defs>
      <rect width="800" height="1000" fill="url(#g)"/><circle cx="400" cy="380" r="150" fill="#c49a76"/>
      <rect x="250" y="540" width="300" height="420" rx="60" fill="#2d3e57"/></svg>`;
    const f = await extractFeatures(await render(photo));
    expect(f.isPage).toBe(false);
    const s = scoreFeatures(f, 'marginalia', { version: 1, trainedAt: null, examples: 0, model: null });
    expect(s.overall).toBe(0);
    expect(s.flags).toEqual(['not_a_page']);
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
