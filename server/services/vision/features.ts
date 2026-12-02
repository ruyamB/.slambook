import sharp from 'sharp';

/**
 * Measures a photo of a book page. No AI model: plain image statistics that
 * run in a few hundred milliseconds on a CPU, so scoring happens at upload.
 *
 * Steps:
 *   1. normalise: EXIF rotation, resize to ≤1000 px, white balance on the paper
 *   2. find ink: pixels darker than their own neighbourhood (so shadows don't count)
 *   3. split ink: coloured, faint (pencil-like) and dark; find the printed text block
 *   4. decide what is handwriting: coloured or faint ink, dark ink outside the
 *      text block, and dark ink inside it when its rows are not print-regular
 *   5. measure: hand ink, margin ink, pen colours, underlines, spread, paper age,
 *      photo quality, and a perceptual hash for duplicate detection
 */

export interface VisualFeatures {
  /** Analysed size after resizing. */
  width: number;
  height: number;
  /** Share of the page covered by any ink (print included). */
  inkCoverage: number;
  /** Share of the page covered by ink judged to be handwriting or marks. */
  handInk: number;
  /** Share of the margin area (outside the text block) covered by hand ink. */
  marginInk: number;
  /** Share of the page covered by coloured marks (pens, highlighters). */
  colourInk: number;
  /** Distinct colour families among the marks (red, orange, yellow, green, blue, purple). */
  colourFamilies: number;
  /** Share of the page covered by faint, pencil-like marks. */
  faintInk: number;
  /** Horizontal hand-drawn runs long enough to be underlines. */
  underlines: number;
  /** Share of page tiles that contain hand ink (how spread out the marks are). */
  spread: number;
  /** 0–1: how regular the dark ink's line rhythm is (print ≈ high, handwriting ≈ low). */
  printRegularity: number;
  /** 0–1: share of dark in-block ink counted as handwriting (uncertain when 0 < x < 1). */
  darkHandShare: number;
  /** 0–1 warmth of the paper. Old paper and warm lamps both raise it. */
  yellowing: number;
  /** 0–1 photo quality parts. */
  sharpness: number;
  exposure: number;
  glare: number;
  photoQuality: number;
  /** Printed text block as fractions of the page, or null when no print was found. */
  textBlock: { x0: number; x1: number; y0: number; y1: number } | null;
  /** 64-bit perceptual hash, hex. */
  phash: string;
  /**
   * Fingerprint of where the handwriting sits (print removed), or null when there is
   * too little handwriting to fingerprint. Two photos are the same contribution only
   * when the page hash AND this print match (rubric.ts isPossibleDuplicate).
   */
  handPrint: string | null;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

/** Ink contrast thresholds against the local background (fraction darker). */
const DARK = 0.24;
const FAINT = 0.1;
/** Saturation above which a mark counts as coloured. */
const CHROMA = 0.2;

export async function extractFeatures(input: Buffer): Promise<VisualFeatures> {
  const { data, info } = await sharp(input, { failOn: 'none' })
    .rotate()
    .resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const N = W * H;
  const ch = info.channels;

  // ── 1. paper colour, exposure, glare ───────────────────
  const lum = new Float32Array(N);
  let glareCount = 0;
  for (let i = 0; i < N; i++) {
    const r = data[i * ch], g = data[i * ch + 1], b = data[i * ch + 2];
    lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (r > 250 && g > 250 && b > 250) glareCount++;
  }
  const sortedLum = Float32Array.from(lum).sort();
  const p85 = sortedLum[Math.floor(N * 0.85)];
  const p97 = sortedLum[Math.floor(N * 0.97)];
  let pr = 0, pg = 0, pb = 0, pn = 0;
  for (let i = 0; i < N; i++) {
    if (lum[i] >= p85 && lum[i] <= p97) { pr += data[i * ch]; pg += data[i * ch + 1]; pb += data[i * ch + 2]; pn++; }
  }
  pr /= pn || 1; pg /= pn || 1; pb /= pn || 1;
  const paperLum = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
  const warmth = ((pr + pg) / 2 - pb) / Math.max(1, (pr + pg) / 2);
  const yellowing = clamp((warmth - 0.04) / 0.22);
  const exposure = paperLum < 120 ? clamp((paperLum - 60) / 60) : paperLum > 250 ? 0.6 : 1;
  const glare = glareCount / N;

  // ── 2. white balance on the paper; balanced luminance ──
  const gr = paperLum / Math.max(1, pr), gg = paperLum / Math.max(1, pg), gb = paperLum / Math.max(1, pb);
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), L = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    R[i] = Math.min(255, data[i * ch] * gr);
    G[i] = Math.min(255, data[i * ch + 1] * gg);
    B[i] = Math.min(255, data[i * ch + 2] * gb);
    L[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
  }

  // Local background: a heavy blur of the luminance. Ink = darker than its surroundings.
  const lumBytes = Buffer.alloc(N);
  for (let i = 0; i < N; i++) lumBytes[i] = Math.round(L[i]);
  const bg = await sharp(lumBytes, { raw: { width: W, height: H, channels: 1 } }).blur(14).raw().toBuffer();

  // Sharpness: variance of the Laplacian.
  let lapSum = 0, lapSq = 0, lapN = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const v = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - W] - L[i + W];
      lapSum += v; lapSq += v * v; lapN++;
    }
  }
  const lapVar = lapSq / lapN - (lapSum / lapN) ** 2;
  const sharpness = clamp((Math.log10(lapVar + 1) - 1.3) / 1.4);
  const photoQuality = clamp(0.5 * sharpness + 0.35 * exposure + 0.15 * (1 - Math.min(1, glare * 20)));

  // The page. On a coarse grid, cells much darker than paper are the table or a
  // hand around the page; those cells and one cell around them are left out, so
  // the paper's edge against the table is never counted as ink.
  const CELL = 16;
  const cw = Math.ceil(W / CELL), chh = Math.ceil(H / CELL);
  const cellSum = new Float32Array(cw * chh), cellN = new Uint16Array(cw * chh);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = Math.floor(y / CELL) * cw + Math.floor(x / CELL);
      cellSum[c] += L[y * W + x]; cellN[c]++;
    }
  }
  const darkCell = new Uint8Array(cw * chh);
  for (let c = 0; c < cw * chh; c++) darkCell[c] = cellSum[c] / Math.max(1, cellN[c]) < paperLum * 0.4 ? 1 : 0; // tables are ~20% of paper; dense print stays above ~50%
  const offPage = new Uint8Array(cw * chh);
  for (let cy = 0; cy < chh; cy++) {
    for (let cx = 0; cx < cw; cx++) {
      for (let dy = -1; dy <= 1 && !offPage[cy * cw + cx]; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const yy = cy + dy, xx = cx + dx;
          if (yy >= 0 && yy < chh && xx >= 0 && xx < cw && darkCell[yy * cw + xx]) { offPage[cy * cw + cx] = 1; break; }
        }
      }
    }
  }
  const page = new Uint8Array(N);
  let pageN = 0;
  const fx = Math.round(W * 0.02), fy = Math.round(H * 0.02); // photo edges: page borders, table lines
  for (let y = fy; y < H - fy; y++) {
    for (let x = fx; x < W - fx; x++) {
      const i = y * W + x;
      if (!offPage[Math.floor(y / CELL) * cw + Math.floor(x / CELL)] && bg[i] > paperLum * 0.72) { page[i] = 1; pageN++; }
    }
  }
  pageN = Math.max(1, pageN);

  // ── 3. classify ink pixels ─────────────────────────────
  // 0 none · 1 dark (print or dark pen) · 2 faint · 3 coloured
  const kind = new Uint8Array(N);
  const hueOf = new Int16Array(N).fill(-1);
  const chromaOf = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (!page[i]) continue;
    const back = Math.max(1, bg[i]);
    const contrast = (back - L[i]) / back;
    const mx = Math.max(R[i], G[i], B[i]), mn = Math.min(R[i], G[i], B[i]);
    const chroma = (mx - mn) / (mx + 1);
    chromaOf[i] = chroma;
    if (chroma > CHROMA && contrast > 0.05 && mx > 40) {
      kind[i] = 3;
      hueOf[i] = hue(R[i], G[i], B[i], mx, mn);
    } else if (contrast > DARK) kind[i] = 1;
    else if (contrast > FAINT) kind[i] = 2;
  }

  // Next to dark ink, faint pixels are the soft edges of printed letters and weakly
  // coloured ones are lens fringes, so they are dropped. Isolated faint specks are paper grain.
  const nearDark = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= H) continue;
      for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < W && kind[yy * W + xx] === 1) return true;
      }
    }
    return false;
  };
  let inkCount = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const k = kind[i];
      if (k === 2) {
        let n = 0;
        if (x > 0 && kind[i - 1]) n++; if (x < W - 1 && kind[i + 1]) n++;
        if (y > 0 && kind[i - W]) n++; if (y < H - 1 && kind[i + W]) n++;
        if (n < 2 || nearDark(x, y, 2)) kind[i] = 0;
      } else if (k === 3 && chromaOf[i] < 0.35 && nearDark(x, y, 1)) {
        kind[i] = 1;
      }
      if (kind[i]) inkCount++;
    }
  }

  // ── 4. the printed text block, from dark ink ───────────
  const colProfile = new Float32Array(W), rowProfile = new Float32Array(H);
  let darkCount = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (kind[y * W + x] === 1) { colProfile[x]++; rowProfile[y]++; darkCount++; }
    }
  }
  const xs = denseSpan(colProfile, H);
  const ys = denseSpan(rowProfile, W);
  const textBlock = xs && ys && darkCount / pageN > 0.01 ? { x0: xs[0], x1: xs[1], y0: ys[0], y1: ys[1] } : null;

  // Print regularity: autocorrelation of the dark-ink row profile inside the block.
  let printRegularity = 0;
  if (textBlock) {
    const prof: number[] = [];
    for (let y = textBlock.y0; y <= textBlock.y1; y++) {
      let c = 0;
      for (let x = textBlock.x0; x <= textBlock.x1; x++) if (kind[y * W + x] === 1) c++;
      prof.push(c);
    }
    printRegularity = autocorrPeak(prof, 8, 80);
  }
  // Regular rows → print. Irregular dark ink inside the block → probably handwriting.
  const darkHandShare = textBlock ? clamp((0.45 - printRegularity) / 0.3) : darkCount / pageN > 0.002 ? 1 : 0;

  // ── 5. hand ink, margins, colours, spread, underlines ──
  const inBlock = (x: number, y: number) => !!textBlock && x >= textBlock.x0 && x <= textBlock.x1 && y >= textBlock.y0 && y <= textBlock.y1;
  const TILE = 40;
  const tilesX = Math.ceil(W / TILE), tilesY = Math.ceil(H / TILE);
  const tileHand = new Uint16Array(tilesX * tilesY);
  const hand = new Uint8Array(N);
  let handCount = 0, marginHand = 0, marginArea = 0, colourCount = 0, faintCount = 0;
  const families = new Map<string, number>();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const k = kind[i];
      const block = inBlock(x, y);
      if (!page[i]) continue;
      if (!block) marginArea++;
      if (!k) continue;
      let w = 0;
      if (k === 3) { w = 1; colourCount++; const f = family(hueOf[i]); families.set(f, (families.get(f) ?? 0) + 1); }
      else if (k === 2) { w = 1; faintCount++; }
      else if (!block) w = textBlock ? 1 : darkHandShare;
      else w = darkHandShare;
      if (w > 0) {
        handCount += w;
        if (!block) marginHand += w;
        if (w >= 0.5) { hand[i] = 1; tileHand[Math.floor(y / TILE) * tilesX + Math.floor(x / TILE)]++; }
      }
    }
  }
  // a pen colour counts once it is a real share of the marks, not a few fringe pixels
  const minFamily = Math.max(pageN * 0.0008, colourCount * 0.1);
  const colourFamilies = [...families.values()].filter((n) => n >= minFamily).length;
  let tilesWithHand = 0;
  for (const t of tileHand) if (t >= 12) tilesWithHand++;

  // Underlines: long horizontal runs of hand ink (coloured or faint, or dark outside print rows).
  let underlines = 0;
  let lastRow = -10;
  const minRun = Math.max(50, W * 0.12);
  for (let y = 0; y < H; y++) {
    let run = 0, gap = 0, best = 0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      // a pen line, not the dark print it runs under; tolerate gaps of up to 3 px
      if (hand[i] && kind[i] !== 1) { run += 1 + gap; gap = 0; }
      else if (run > 0 && gap < 3) gap++;
      else { run = 0; gap = 0; }
      if (run > best) best = run;
    }
    if (best >= minRun) {
      if (y - lastRow > 6) underlines++;
      lastRow = y;
    }
  }

  return {
    width: W,
    height: H,
    inkCoverage: round(inkCount / pageN),
    handInk: round(handCount / pageN),
    marginInk: round(marginArea ? marginHand / marginArea : 0),
    colourInk: round(colourCount / pageN),
    colourFamilies,
    faintInk: round(faintCount / pageN),
    underlines,
    spread: round(clamp(tilesWithHand / Math.max(1, (tilesX * tilesY * pageN) / N))),
    printRegularity: round(printRegularity, 3),
    darkHandShare: round(darkHandShare, 3),
    yellowing: round(yellowing, 3),
    sharpness: round(sharpness, 3),
    exposure: round(exposure, 3),
    glare: round(glare),
    photoQuality: round(photoQuality, 3),
    textBlock: textBlock
      ? { x0: round(textBlock.x0 / W, 3), x1: round(textBlock.x1 / W, 3), y0: round(textBlock.y0 / H, 3), y1: round(textBlock.y1 / H, 3) }
      : null,
    phash: await perceptualHash(input),
    // Faint (pencil-like) pixels flip in and out with exposure, so the print uses the steadier ink.
    handPrint: handCount / pageN >= HAND_HASH_MIN_INK ? handPrint(hand.map((h, i) => (h && kind[i] !== 2 ? 1 : 0)), W, H) : null,
  };
}

function hue(r: number, g: number, b: number, mx: number, mn: number): number {
  const d = mx - mn || 1;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return Math.round(h < 0 ? h + 360 : h);
}

function family(h: number): string {
  if (h < 0) return 'none';
  if (h >= 345 || h < 20) return 'red';
  if (h < 45) return 'orange';
  if (h < 70) return 'yellow';
  if (h < 170) return 'green';
  if (h < 275) return 'blue'; // blue-black ballpoint leans violet
  return 'purple';
}

/** Longest dense run of a projection profile (allowing small gaps): where the printed block sits. */
function denseSpan(profile: Float32Array, depth: number): [number, number] | null {
  const n = profile.length;
  const k = Math.max(3, Math.round(n / 60));
  const smooth = new Float32Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += profile[i];
    if (i >= k) acc -= profile[i - k];
    smooth[i] = acc / Math.min(i + 1, k) / depth;
  }
  // a robust peak (90th percentile), so one stray vertical line can't dominate
  const max = Float32Array.from(smooth).sort()[Math.floor(n * 0.9)];
  if (max < 0.01) return null;
  const thr = max * 0.3;
  const gap = Math.round(n * 0.04);
  let best: [number, number] | null = null;
  let start = -1, lastOn = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && smooth[i] >= thr;
    if (on) {
      if (start < 0) start = i;
      lastOn = i;
    } else if (start >= 0 && (i === n || i - lastOn > gap)) {
      if (!best || lastOn - start > best[1] - best[0]) best = [start, lastOn];
      start = -1;
    }
  }
  return best && best[1] - best[0] > n * 0.15 ? best : null;
}

/** Highest normalised autocorrelation of a profile across a range of lags. */
function autocorrPeak(profile: number[], minLag: number, maxLag: number): number {
  const n = profile.length;
  if (n < minLag * 3) return 0;
  const mean = profile.reduce((a, b) => a + b, 0) / n;
  const d = profile.map((v) => v - mean);
  const zero = d.reduce((a, v) => a + v * v, 0);
  if (zero <= 0) return 0;
  let peak = 0;
  for (let lag = minLag; lag <= Math.min(maxLag, Math.floor(n / 2)); lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += d[i] * d[i + lag];
    peak = Math.max(peak, s / zero);
  }
  return clamp(peak);
}

/** Below this share of the page in hand ink there is nothing distinctive to fingerprint. */
const HAND_HASH_MIN_INK = 0.006;

/**
 * Where the handwriting sits: the hand-ink mask as a 16×16 density grid, lightly
 * smoothed and normalised to its densest cell, quantised to 4 bits per cell (256
 * hex chars, one per cell). Compared by cosine similarity (rubric.ts handPrintSimilarity), which is far
 * steadier than a DCT hash of a binary mask under resizing, JPEG and exposure.
 */
function handPrint(hand: Uint8Array, W: number, H: number): string {
  const S = 16;
  const sum = new Float32Array(S * S), count = new Float32Array(S * S);
  for (let y = 0; y < H; y++) {
    const cy = Math.min(S - 1, Math.floor((y * S) / H));
    for (let x = 0; x < W; x++) {
      const c = cy * S + Math.min(S - 1, Math.floor((x * S) / W));
      sum[c] += hand[y * W + x]; count[c]++;
    }
  }
  const density = sum.map((v, i) => (count[i] ? v / count[i] : 0));
  const smooth = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let t = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy >= 0 && yy < S && xx >= 0 && xx < S) { const w = dx === 0 && dy === 0 ? 4 : 1; t += w * density[yy * S + xx]; n += w; }
      }
      smooth[y * S + x] = t / n;
    }
  }
  const max = Math.max(...smooth) || 1;
  return Array.from(smooth, (v) => Math.round((v / max) * 15).toString(16)).join('');
}

/** DCT perceptual hash: 32×32 greyscale, top-left 8×8 DCT terms against their median. */
export async function perceptualHash(input: Buffer): Promise<string> {
  const px = await sharp(input, { failOn: 'none' }).rotate().greyscale().resize(32, 32, { fit: 'fill' }).raw().toBuffer();
  return dctHash(px);
}

/** The DCT hash of any 32×32 single-channel map. */
export function dctHash(px: ArrayLike<number>): string {
  const S = 32;
  const cos = Array.from({ length: 8 }, (_, u) => Array.from({ length: S }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * S))));
  const coeffs: number[] = [];
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let s = 0;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) s += px[y * S + x] * cos[u][y] * cos[v][x];
      coeffs.push(s);
    }
  }
  const median = [...coeffs.slice(1)].sort((a, b) => a - b)[31];
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    let nib = 0;
    for (let j = 0; j < 4; j++) nib = (nib << 1) | (coeffs[i + j] > median ? 1 : 0);
    hex += nib.toString(16);
  }
  return hex;
}
