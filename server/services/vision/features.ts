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
  /** Share of the page covered by hand ink outside the printed text column (margins, gaps, endpapers). */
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
  /** 0–1: share of dark ink that sits in printed text lines (print ≈ high, handwriting ≈ low). */
  printRegularity: number;
  /** Printed text lines found (letter-sized blobs chained along shared baselines). */
  printLines: number;
  /** Several lines of print: a photo of a book page, not a person, logo or wall. */
  isPage: boolean;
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

/** An ink blob: its box on the photo and (r*) its box along the text direction. */
interface Blob { x0: number; y0: number; x1: number; y1: number; rx0: number; ry0: number; rx1: number; ry1: number; side: number; n: number; dark: number; faint: number; colour: number }

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

/** Ink contrast thresholds against the local background (fraction darker). */
const DARK = 0.24;
const FAINT = 0.1;
/** Saturation above which a mark counts as coloured. */
const CHROMA = 0.2;
/** How much sharper a half's own text angle must be to override the whole photo's angle. */
const HALF_ANGLE_GAIN = 1.25;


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
  // sharp hands back 3 channels for a blurred 1-channel image unless told otherwise.
  const bg = await sharp(lumBytes, { raw: { width: W, height: H, channels: 1 } }).blur(14).extractChannel(0).raw().toBuffer();
  if (bg.length !== N) throw new Error(`background has ${bg.length / N} channels`);

  // Local paper colour: lamp light and shadows tint the page unevenly, so each pixel's
  // colour is judged against the paper around it. Per 48-px cell the paper is the
  // brightest tenth of pixels, so ink and highlighter strips do not become "paper".
  const PC = 48;
  const pcw = Math.ceil(W / PC), pch = Math.ceil(H / PC);
  const cellRgb = Buffer.alloc(pcw * pch * 3);
  for (let cy = 0; cy < pch; cy++) {
    for (let cx = 0; cx < pcw; cx++) {
      const hist = new Uint32Array(256);
      const y1 = Math.min(H, (cy + 1) * PC), x1 = Math.min(W, (cx + 1) * PC);
      for (let y = cy * PC; y < y1; y++) for (let x = cx * PC; x < x1; x++) hist[Math.min(255, Math.floor(L[y * W + x]))]++;
      let cut = 255;
      for (let acc = 0, want = (y1 - cy * PC) * (x1 - cx * PC) * 0.1; cut > 0; cut--) { acc += hist[cut]; if (acc >= want) break; }
      let sr = 0, sg = 0, sb = 0, sn = 0;
      for (let y = cy * PC; y < y1; y++) for (let x = cx * PC; x < x1; x++) {
        const i = y * W + x;
        if (L[i] >= cut) { sr += R[i]; sg += G[i]; sb += B[i]; sn++; }
      }
      const c = (cy * pcw + cx) * 3;
      const k = Math.max(1, sn);
      cellRgb[c] = sr / k; cellRgb[c + 1] = sg / k; cellRgb[c + 2] = sb / k;
    }
  }
  const bgRgb = await sharp(cellRgb, { raw: { width: pcw, height: pch, channels: 3 } })
    .resize(W, H, { kernel: 'linear', fit: 'fill' }).raw().toBuffer();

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
      // Paper in shadow is still paper: judge against the local paper brightness, as long
      // as that is plausibly paper (not a dark table) at all.
      const lp = 0.2126 * bgRgb[i * 3] + 0.7152 * bgRgb[i * 3 + 1] + 0.0722 * bgRgb[i * 3 + 2];
      if (!offPage[Math.floor(y / CELL) * cw + Math.floor(x / CELL)] && lp > paperLum * 0.5 && bg[i] > lp * 0.72) { page[i] = 1; pageN++; }
    }
  }
  pageN = Math.max(1, pageN);

  // ── 3. classify ink pixels ─────────────────────────────
  // 0 none · 1 dark (print or dark pen) · 2 faint · 3 coloured · 4 soft edge of dark ink
  const kind = new Uint8Array(N);
  const hueOf = new Int16Array(N).fill(-1);
  const chromaOf = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (!page[i]) continue;
    const back = Math.max(1, bg[i]);
    const contrast = (back - L[i]) / back;
    const br = Math.max(1, bgRgb[i * 3]), bgg = Math.max(1, bgRgb[i * 3 + 1]), bb = Math.max(1, bgRgb[i * 3 + 2]);
    const r = R[i] * (back / br), g = G[i] * (back / bgg), b = B[i] * (back / bb);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    // Colourfulness against the local paper: a dark pixel's small tint (warm lamp light on
    // black print) stays small, while a blue or red pen stands out.
    const chroma = (mx - mn) / Math.max(mx + 1, back);
    chromaOf[i] = chroma;
    // Very dark pixels with a mild tint are sepia or brown print, not a coloured pen.
    const h = chroma > CHROMA ? hue(r, g, b, mx, mn) : -1;
    const sepia = contrast > 0.45 && chroma < 0.35 && (h < 60 || h > 340); // warm tints only
    if (chroma > CHROMA && contrast > 0.05 && mx > 40 && !sepia) {
      kind[i] = 3;
      hueOf[i] = h;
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
        // Soft letter edges join their letter (kind 4) so strokes are not split into specks.
        if (nearDark(x, y, 2)) kind[i] = 4;
        else if (n < 2) kind[i] = 0;
      } else if (k === 3 && chromaOf[i] < 0.35 && nearDark(x, y, 1)) {
        kind[i] = 1;
      }
      if (kind[i]) inkCount++;
    }
  }

  // ── 4. ink blobs (8-connected components) ───────────────
  const comp = new Int32Array(N).fill(-1);
  const comps: Blob[] = [];
  const stack = new Int32Array(N);
  const half = Math.floor(W / 2);
  for (let i0 = 0; i0 < N; i0++) {
    if (!kind[i0] || comp[i0] !== -1) continue;
    const id = comps.length;
    const b: Blob = { x0: W, y0: H, x1: 0, y1: 0, rx0: Infinity, ry0: Infinity, rx1: -Infinity, ry1: -Infinity, side: 0, n: 0, dark: 0, faint: 0, colour: 0 };
    let sp = 0;
    stack[sp++] = i0;
    comp[i0] = id;
    while (sp) {
      const i = stack[--sp];
      const x = i % W, y = (i - x) / W;
      b.n++;
      if (kind[i] === 1 || kind[i] === 4) b.dark++; else if (kind[i] === 2) b.faint++; else b.colour++;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          const j = yy * W + xx;
          if (kind[j] && comp[j] === -1) { comp[j] = id; stack[sp++] = j; }
        }
      }
    }
    b.side = (b.x0 + b.x1) / 2 < half ? 0 : 1;
    comps.push(b);
  }

  // ── 5. text direction ────────────────────────────────
  // Phone photos are often taken at an angle. Letter-sized dark blobs line up along the
  // printed lines; the angle at which their centres pile into the sharpest row profile is
  // the text direction. Only letter-sized blobs vote, so wood grain, leaf veins and page
  // edges cannot steer it. Each half gets its own angle: a spread's pages tilt differently.
  const minH = Math.max(4, Math.round(H * 0.004)), maxH = Math.round(H * 0.05);
  const letters = comps.filter((b) => {
    const h = b.y1 - b.y0 + 1, w = b.x1 - b.x0 + 1, d = b.n / (w * h);
    return b.dark / b.n >= 0.6 && h >= minH && h <= maxH * 1.4 && w <= 14 * h && d > 0.12 && d < 0.9;
  });
  const diag = Math.ceil(Math.hypot(W, H));
  // Bins about half a letter tall: fine enough to split lines, coarse enough to fill.
  const letterH = letters.map((b) => b.y1 - b.y0 + 1).sort((a, b) => a - b)[Math.floor(letters.length / 2)] ?? 8;
  const binW = Math.max(2, Math.round(letterH / 2));
  const bins = new Float32Array(Math.ceil((2 * diag) / binW) + 2);
  const textAngle = (side?: number, prior?: number) => {
    const pts = letters.filter((b) => side === undefined || b.side === side);
    let best = 0, bestScore = -1, priorScore = -1;
    // A half searches near the whole photo's angle: a lattice diagonal of letters (45°) can
    // otherwise tie with a curled page's real, varying tilt.
    const centre = prior === undefined ? 0 : Math.round((prior * 180) / Math.PI);
    const span = prior === undefined ? 45 : 25;
    for (let deg = centre - span; deg <= centre + span; deg += 1) {
      const t = (deg * Math.PI) / 180, sn = Math.sin(t), cs = Math.cos(t);
      bins.fill(0);
      for (const b of pts) {
        const x = (b.x0 + b.x1) / 2, y = b.y1; // bottoms sit on the baseline
        bins[Math.floor((-x * sn + y * cs + diag) / binW)] += 1;
      }
      let sc = 0;
      for (let k = 0; k < bins.length; k++) sc += bins[k] * bins[k];
      if (sc > bestScore) { bestScore = sc; best = t; }
      if (prior !== undefined && Math.abs(t - prior) < 0.009) priorScore = sc;
    }
    // A half keeps the whole photo's angle unless its own is clearly sharper.
    return prior !== undefined && bestScore < HALF_ANGLE_GAIN * priorScore ? prior : best;
  };
  const whole = textAngle();
  const angles = [textAngle(0, whole), textAngle(1, whole)];
  const trig = angles.map((t) => ({ sin: Math.sin(t), cos: Math.cos(t) }));
  // Each blob's box along its half's text direction.
  for (let i = 0; i < N; i++) {
    const c = comp[i];
    if (c < 0) continue;
    const b = comps[c];
    const x = i % W, y = (i - x) / W;
    const { sin: sinA, cos: cosA } = trig[b.side];
    const rx = x * cosA + y * sinA, ry = -x * sinA + y * cosA;
    if (rx < b.rx0) b.rx0 = rx; if (rx > b.rx1) b.rx1 = rx; if (ry < b.ry0) b.ry0 = ry; if (ry > b.ry1) b.ry1 = ry;
  }

  // ── 6. printed text lines (measured along the text direction) ──
  // Print candidates: dark blobs the size of a letter or word, of normal density.
  const bh = (b: Blob) => b.ry1 - b.ry0 + 1, bw = (b: Blob) => b.rx1 - b.rx0 + 1;
  const isCandidate = (b: Blob) => {
    const h = bh(b), w = bw(b);
    const density = b.n / (w * h);
    return b.dark / b.n >= 0.6 && b.colour / b.n < 0.3 && h >= minH && h <= maxH && w <= 14 * h && density > 0.12 && density < 0.9;
  };
  const cand = comps.map((b, i) => (isCandidate(b) ? i : -1)).filter((i) => i >= 0);
  const heights = cand.map((i) => bh(comps[i])).sort((a, b) => a - b);
  const xh = heights.length ? heights[Math.floor(heights.length / 2)] : minH;

  // Chain candidates that share a baseline, have similar heights and sit close side by side.
  const parent = new Int32Array(comps.length).map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const cell = Math.max(8, maxH * 2);
  const grid = new Map<number, number[]>();
  const gkey = (gx: number, gy: number) => gy * 100000 + gx;
  for (const i of cand) {
    const b = comps[i];
    const k = gkey(Math.floor((b.rx0 + diag) / cell), Math.floor((b.ry1 + diag) / cell));
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
  }
  for (const i of cand) {
    const a = comps[i];
    const ha = bh(a);
    const gx = Math.floor((a.rx0 + diag) / cell), gy = Math.floor((a.ry1 + diag) / cell);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const j of grid.get(gkey(gx + dx, gy + dy)) ?? []) {
        if (j <= i) continue;
        const c = comps[j];
        const hc = bh(c);
        const gap = Math.max(c.rx0 - a.rx1, a.rx0 - c.rx1);
        const hm = Math.max(ha, hc);
        // a little extra baseline slack with distance: pages curve towards the gutter
        if (Math.abs(a.ry1 - c.ry1) <= 0.4 * hm + 0.15 * Math.max(0, gap) && Math.abs(ha - hc) <= 0.6 * hm && gap <= 1.6 * hm) {
          parent[find(i)] = find(j);
        }
      }
    }
  }
  const groups = new Map<number, number[]>();
  for (const i of cand) { const r = find(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(i); }
  let lines: { members: number[]; side: number; h: number; x0: number; x1: number; y0: number; y1: number; px0: number; px1: number; py0: number; py1: number }[] = [];
  const isPrint = new Uint8Array(comps.length);
  for (const group of groups.values()) {
    // A mark drawn right beside a line (a squiggle, a bracket) can chain onto its end.
    // Trim end members that stand apart and are a different height from the rest.
    const members = [...group].sort((a, b) => comps[a].rx0 - comps[b].rx0);
    const medH = () => [...members].map((m) => bh(comps[m])).sort((a, b) => a - b)[Math.floor(members.length / 2)];
    while (members.length >= 4) {
      const hm = medH();
      const [a, b2] = [comps[members[0]], comps[members[1]]];
      const [y, z] = [comps[members[members.length - 1]], comps[members[members.length - 2]]];
      if (b2.rx0 - a.rx1 > 0.6 * hm && Math.abs(bh(a) - hm) > 0.25 * hm) members.shift();
      else if (y.rx0 - z.rx1 > 0.6 * hm && Math.abs(bh(y) - hm) > 0.25 * hm) members.pop();
      else break;
    }
    if (members.length < 3) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, px0 = W, px1 = 0, py0 = H, py1 = 0;
    for (const m of members) {
      const b = comps[m];
      x0 = Math.min(x0, b.rx0); x1 = Math.max(x1, b.rx1); y0 = Math.min(y0, b.ry0); y1 = Math.max(y1, b.ry1);
      px0 = Math.min(px0, b.x0); px1 = Math.max(px1, b.x1); py0 = Math.min(py0, b.y0); py1 = Math.max(py1, b.y1);
    }
    // Five or more letters, or (small photos, where letters merge) three or more whole words.
    if (x1 - x0 < W * (members.length >= 5 ? 0.1 : 0.15)) continue;
    // One line of print is about one letter tall; a chain spanning several rows is notes.
    const lineH = [...members].map((m) => bh(comps[m])).sort((a, b) => a - b)[Math.floor(members.length / 2)];
    if (y1 - y0 > 2.5 * lineH + 0.03 * (x1 - x0)) continue;
    const hs = members.map((m) => bh(comps[m])).sort((a, b) => a - b);
    lines.push({ members, side: comps[members[0]].side, h: hs[Math.floor(hs.length / 2)], x0, x1, y0, y1, px0, px1, py0, py1 });
  }
  // A book sets its text in one main size. "Lines" of much smaller letters than that are
  // neat handwriting (glosses in a margin) that happened to chain; headings are larger and stay.
  if (lines.length >= 3) {
    const byH = [...lines].sort((a, b) => a.h - b.h);
    const total = byH.reduce((t, l) => t + l.members.length, 0);
    let acc = 0, mainH = byH[byH.length - 1].h;
    for (const l of byH) { acc += l.members.length; if (acc >= total / 2) { mainH = l.h; break; } }
    lines = lines.filter((l) => l.h >= 0.65 * mainH);
  }
  for (const l of lines) for (const m of l.members) isPrint[m] = 1;
  // Letters that did not chain (touching neighbours, odd spacing) but sit inside a print
  // line's band at letter height are print too. Flat strokes (underlines) are not.
  for (let c = 0; c < comps.length; c++) {
    const b = comps[c];
    if (isPrint[c] || b.dark / b.n < 0.6 || b.colour / b.n >= 0.3) continue;
    const h = bh(b), cx = (b.rx0 + b.rx1) / 2, cy = (b.ry0 + b.ry1) / 2;
    if (bw(b) > 14 * h) continue; // a pen stroke run through the letters, not a word
    for (const l of lines) {
      if (l.side !== b.side || h < 0.5 * l.h || h > 1.8 * l.h) continue;
      if (cx >= l.x0 - l.h && cx <= l.x1 + l.h && cy >= l.y0 && cy <= l.y1) { isPrint[c] = 1; break; }
    }
  }
  // A book page shows several lines of print. Photos of people, logos and walls do not.
  const isPage = lines.length >= 3;

  // ── 7. the sheet the print is on ─────────────────────
  // Wood grain, leaves, cloth and the facing book also hold dark specks. The page is the
  // paper the print lines sit on: grow from the cells under print through cells of the same
  // paper (brightness and tint), so handwriting must be on that sheet to count.
  const sheet = new Uint8Array(pcw * pch);
  if (lines.length) {
    const seeds: number[] = [];
    for (let c = 0; c < comps.length; c++) {
      if (!isPrint[c]) continue;
      const b = comps[c];
      const cell = Math.floor((b.y0 + b.y1) / 2 / PC) * pcw + Math.floor((b.x0 + b.x1) / 2 / PC);
      if (!sheet[cell]) { sheet[cell] = 1; seeds.push(cell); }
    }
    const lumOf = (c: number) => 0.2126 * cellRgb[c * 3] + 0.7152 * cellRgb[c * 3 + 1] + 0.0722 * cellRgb[c * 3 + 2];
    const tint = (c: number) => { const l = Math.max(1, lumOf(c)); return [cellRgb[c * 3] / l, cellRgb[c * 3 + 2] / l]; };
    const seedLum = seeds.map(lumOf).sort((a, b) => a - b);
    const seedR = seeds.map((c) => tint(c)[0]).sort((a, b) => a - b), seedB = seeds.map((c) => tint(c)[1]).sort((a, b) => a - b);
    const pLum = seedLum[Math.floor(seeds.length / 2)], pR = seedR[Math.floor(seeds.length / 2)], pB = seedB[Math.floor(seeds.length / 2)];
    const isPaper = (c: number) => {
      const [r, bl] = tint(c);
      return lumOf(c) > pLum * 0.7 && Math.abs(r - pR) < 0.12 && Math.abs(bl - pB) < 0.12;
    };
    const queue = [...seeds];
    while (queue.length) {
      const c = queue.pop()!;
      const cx = c % pcw, cy = (c - cx) / pcw;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= pcw || ny >= pch) continue;
        const n = ny * pcw + nx;
        if (!sheet[n] && isPaper(n)) { sheet[n] = 1; queue.push(n); }
      }
    }
  }
  const onSheet = (b: Blob) => !lines.length || sheet[Math.floor((b.y0 + b.y1) / 2 / PC) * pcw + Math.floor((b.x0 + b.x1) / 2 / PC)] === 1;

  // ── 8. handwriting, margins, colours, spread, underlines ──
  const minBlob = Math.max(12, Math.round(0.15 * xh * xh));
  const TILE = 40;
  const tilesX = Math.ceil(W / TILE), tilesY = Math.ceil(H / TILE);
  const tileHand = new Uint16Array(tilesX * tilesY);
  const isHand = new Uint8Array(comps.length);
  let handCount = 0, marginHand = 0, colourCount = 0, faintCount = 0, darkCount = 0, darkHand = 0, printCount = 0, underlines = 0;
  const pageArea = pageN;
  const inLineColumn = (cx: number, cy: number) =>
    lines.some((l) => cx >= l.x0 - xh && cx <= l.x1 + xh && cy >= l.y0 - 3 * xh && cy <= l.y1 + 3 * xh);
  for (let c = 0; c < comps.length; c++) {
    const b = comps[c];
    darkCount += b.dark;
    if (isPrint[c]) { printCount += b.n; continue; }
    const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
    const rw = bw(b), rh = bh(b);
    if (b.n < minBlob) continue; // grain, dust, stray specks
    if (!onSheet(b)) continue; // the table, the background, the other book
    const density = b.n / (w * h);
    // Big solid regions are photos, illustrations, shadows or tabs, not writing.
    if (w * h > pageArea * 0.06 && density > 0.45 && b.colour / b.n < 0.5) continue;
    // Printed structure, not pen: the gutter and page edges (long thin verticals), ruled lines
    // (long, ruler-straight, uncoloured) and frames (large outlines with almost nothing inside).
    const neutral = b.colour / b.n < 0.3;
    if (h > 0.4 * H && w < 0.04 * W && (b.colour / b.n < 0.5 || h > 0.6 * H)) continue;
    if (neutral && rh <= Math.max(3, 0.4 * xh) && rw >= 0.25 * W) continue;
    if (neutral && rw <= Math.max(3, 0.4 * xh) && rh >= 0.3 * H) continue;
    if (neutral && w > 0.3 * W && h > 0.3 * H && density < 0.05) continue;
    // Faint-only blobs count as pencil only when stroke-shaped (thin, not a smudge).
    if (b.faint / b.n > 0.7 && density > 0.5) continue;
    isHand[c] = 1;
    // An underline run along the letters it touches merges with them: count the stroke only.
    const merged = rw >= 8 * xh && rw >= 8 * rh && rh > Math.max(3, 0.9 * xh);
    const share = merged ? Math.min(1, (rw * Math.max(2, 0.25 * xh)) / b.n) : 1;
    handCount += b.n * share;
    colourCount += b.colour * share;
    faintCount += b.faint * share;
    darkHand += b.dark * share;
    const cx = (b.rx0 + b.rx1) / 2, cy = (b.ry0 + b.ry1) / 2;
    if (!isPage || !inLineColumn(cx, cy)) marginHand += b.n * share;
    // a bare line, or a line run along the bottoms of letters it touches (long and flat)
    if ((rw >= 5 * xh && rh <= Math.max(3, 0.9 * xh)) || (rw >= 8 * xh && rw >= 8 * rh)) underlines++;
  }
  // Pixels of handwriting: for colours, spread and the duplicate fingerprint.
  const hand = new Uint8Array(N);
  const families = new Map<string, number>();
  for (let i = 0; i < N; i++) {
    const c = comp[i];
    if (c < 0 || !isHand[c]) continue;
    hand[i] = 1;
    const x = i % W, y = (i - x) / W;
    tileHand[Math.floor(y / TILE) * tilesX + Math.floor(x / TILE)]++;
    if (kind[i] === 3) { const f = family(hueOf[i]); families.set(f, (families.get(f) ?? 0) + 1); }
  }
  // a pen colour counts once it is a real share of the marks, not a few fringe pixels
  const minFamily = Math.max(pageN * 0.0008, colourCount * 0.1);
  const colourFamilies = [...families.values()].filter((n) => n >= minFamily).length;
  let tilesWithHand = 0;
  for (const t of tileHand) if (t >= 12) tilesWithHand++;
  const printShare = darkCount ? printCount / Math.max(1, darkCount + 0) : 0;
  const darkHandShare = darkCount ? darkHand / darkCount : 0;
  const textBlock = lines.length
    ? { x0: Math.min(...lines.map((l) => l.px0)), x1: Math.max(...lines.map((l) => l.px1)), y0: Math.min(...lines.map((l) => l.py0)), y1: Math.max(...lines.map((l) => l.py1)) }
    : null;

  return {
    width: W,
    height: H,
    inkCoverage: round(inkCount / pageN),
    handInk: round(handCount / pageN),
    marginInk: round(marginHand / pageN),
    colourInk: round(colourCount / pageN),
    colourFamilies,
    faintInk: round(faintCount / pageN),
    underlines,
    spread: round(clamp(tilesWithHand / Math.max(1, (tilesX * tilesY * pageN) / N))),
    printRegularity: round(clamp(printShare), 3),
    printLines: lines.length,
    isPage,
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
