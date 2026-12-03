/**
 * Evaluates the visual scorer against reference ratings of real annotated pages.
 *
 *   npm run eval:scorer                 # hand-tuned marks (what ships without a trained model)
 *   npm run eval:scorer -- --trained    # also use server/services/vision/scorer-weights.json
 *   npm run eval:scorer -- --label after
 *
 * Reads calibration/ratings.csv (file,type,reference_score,has_handwriting,notes) and the
 * images in calibration/images/. Reports Spearman rank correlation, mean absolute error,
 * the no-handwriting check, mark saturation and speed; writes calibration/report.html and
 * calibration/features.json (inputs for fitting).
 */
import fs from 'node:fs';
import path from 'node:path';
import { extractFeatures, type VisualFeatures } from '../server/services/vision/features.js';
import { scoreFeatures, featureVector } from '../server/services/vision/score.js';
import type { ContributionType } from '../server/services/reward.js';

const DIR = 'calibration';
const args = process.argv.slice(2);
const useTrained = args.includes('--trained');
const label = args.includes('--label') ? args[args.indexOf('--label') + 1] : useTrained ? 'trained' : 'hand-tuned';

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field || row.length) { row.push(field); if (row.some((x) => x.trim() !== '')) rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
export function spearman(a: number[], b: number[]): number {
  const ra = ranks(a), rb = ranks(b), n = a.length;
  const ma = ra.reduce((s, v) => s + v, 0) / n, mb = rb.reduce((s, v) => s + v, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

async function main() {
  // Every ratings*.csv (e.g. ratings-db.csv for real uploads, ratings.csv for the open set).
  const ratings = fs.readdirSync(DIR).filter((f) => /^ratings.*.csv$/.test(f)).flatMap((f) => parseCsv(fs.readFileSync(path.join(DIR, f), 'utf8')));
  const none = { version: 1, trainedAt: null, examples: 0, model: null };
  const rows: { file: string; type: ContributionType; ref: number; hand: boolean; notes: string; score: number; flags: string[]; marks: Record<string, number | null>; f: VisualFeatures; ms: number }[] = [];
  const featuresOut: Record<string, unknown>[] = [];
  for (const r of ratings) {
    const file = path.join(DIR, 'images', r.file);
    if (!fs.existsSync(file)) { console.warn('missing', r.file); continue; }
    const type = (r.type || 'marginalia') as ContributionType;
    const t = Date.now();
    const f = await extractFeatures(fs.readFileSync(file));
    const s = useTrained ? scoreFeatures(f, type) : scoreFeatures(f, type, none);
    const ms = Date.now() - t;
    const marks = Object.fromEntries(Object.entries(s.dimensions).map(([k, v]) => [k, v?.score ?? null]));
    rows.push({ file: r.file, type, ref: Number(r.reference_score), hand: r.has_handwriting === 'yes', notes: r.notes, score: s.overall, flags: s.flags, marks, f, ms });
    featuresOut.push({ file: r.file, type, reference_score: Number(r.reference_score), has_handwriting: r.has_handwriting === 'yes', inputs: featureVector(f, type) });
  }
  fs.writeFileSync(path.join(DIR, 'features.json'), JSON.stringify(featuresOut, null, 2));

  const rho = spearman(rows.map((r) => r.score), rows.map((r) => r.ref));
  const mae = rows.reduce((s, r) => s + Math.abs(r.score - r.ref), 0) / rows.length;
  const negatives = rows.filter((r) => !r.hand);
  const negPass = negatives.filter((r) => r.score < 10 && (r.flags.includes('no_handwriting') || r.flags.includes('not_a_page'))).length;
  const positives = rows.filter((r) => r.hand);
  const missedHand = positives.filter((r) => r.flags.includes('no_handwriting')).length;
  const allMarks = rows.flatMap((r) => Object.entries(r.marks).filter(([k]) => k !== 'photoQuality').map(([, v]) => v ?? 0));
  const saturation = allMarks.filter((v) => v >= 10).length / Math.max(1, allMarks.length);
  const slow = Math.max(...rows.map((r) => r.ms));

  console.log(`\n${label}: ${rows.length} images`);
  console.log(`  Spearman vs reference   ${rho.toFixed(3)}   (target ≥ 0.70)`);
  console.log(`  Mean abs error          ${mae.toFixed(1)} points`);
  console.log(`  Clean pages < 10 + flag ${negPass}/${negatives.length}   (target all)`);
  console.log(`  Handwriting missed      ${missedHand}/${positives.length}`);
  console.log(`  Marks at 10/10          ${(saturation * 100).toFixed(0)}%   (target ≤ 15%)`);
  console.log(`  Slowest photo           ${slow} ms   (target < 500)`);
  const worst = [...rows].sort((a, b) => Math.abs(b.score - b.ref) - Math.abs(a.score - a.ref)).slice(0, 8);
  console.log('  Worst disagreements:');
  for (const w of worst) console.log(`    ${w.file.padEnd(34)} ref ${String(w.ref).padStart(3)}  got ${String(w.score).padStart(3)}  hand ${(w.f.handInk * 100).toFixed(1)}%  ${w.notes.slice(0, 50)}`);

  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const html = `<!doctype html><meta charset="utf-8"><title>Scorer evaluation: ${esc(label)}</title>
<style>body{font:14px system-ui;margin:24px;color:#0d1117}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #e3e6eb;padding:8px;vertical-align:top;text-align:left}img{width:180px;border-radius:4px}.bad{color:#c53030;font-weight:600}.ok{color:#0f7b54}</style>
<h1>Scorer evaluation: ${esc(label)}</h1>
<p>Spearman <b>${rho.toFixed(3)}</b> · MAE <b>${mae.toFixed(1)}</b> · clean pages passed <b>${negPass}/${negatives.length}</b> · marks at 10/10 <b>${(saturation * 100).toFixed(0)}%</b></p>
<table><tr><th>Image</th><th>Reference</th><th>Score</th><th>Marks</th><th>Measured</th><th>Notes</th></tr>
${[...rows].sort((a, b) => Math.abs(b.score - b.ref) - Math.abs(a.score - a.ref)).map((r) => `<tr><td><img src="images/${esc(r.file)}" loading="lazy"><br>${esc(r.file)}</td><td>${r.ref}</td><td class="${Math.abs(r.score - r.ref) > 25 ? 'bad' : 'ok'}">${r.score}<br>${esc(r.flags.join(', '))}</td><td>${Object.entries(r.marks).map(([k, v]) => `${k}: ${v}`).join('<br>')}</td><td>hand ${(r.f.handInk * 100).toFixed(1)}%<br>margin ${(r.f.marginInk * 100).toFixed(1)}%<br>faint ${(r.f.faintInk * 100).toFixed(1)}%<br>colours ${r.f.colourFamilies}<br>underlines ${r.f.underlines}<br>print rhythm ${r.f.printRegularity}</td><td>${esc(r.notes)}</td></tr>`).join('\n')}
</table>`;
  fs.writeFileSync(path.join(DIR, 'report.html'), html);
  console.log(`  Report: ${path.join(DIR, 'report.html')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('eval-scorer.ts')) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
