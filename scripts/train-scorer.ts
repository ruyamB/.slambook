/**
 * Retrains the visual scorer from reviewers' decisions. Runs in seconds on any
 * laptop: it is a ridge regression over ~14 measured features, not a neural net.
 *
 *   npm run train:scorer                     # read examples from DATABASE_URL, write weights
 *   npm run train:scorer -- --dry-run        # report accuracy, write nothing
 *   npm run train:scorer -- --export ex.json # save the examples to a file
 *   npm run train:scorer -- --from ex.json   # train from a file instead of the database
 *   npm run train:scorer -- --force          # train even with fewer than 30 examples
 *
 * What it learns: for approved pages, the score the reviewer gave *before* the
 * meaning adjustment (final − meaning), i.e. what the photo itself was worth to
 * them. Rejected pages count as 0 at half weight (some are rejected for reasons
 * the photo can't show). Output goes to server/services/vision/scorer-weights.json,
 * which the API picks up on the next deploy.
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODEL_FEATURES, type ModelFeature, type TrainedModel } from '../server/services/vision/score';

export interface Example {
  type: string;
  inputs: Record<ModelFeature, number>;
  ai_score: number | null;
  final_score: number | null;
  meaning_adjust: number;
  decision: 'approved' | 'rejected';
}

const MIN_EXAMPLES = 30;
const LAMBDA = 1.0;
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../server/services/vision/scorer-weights.json');

export function targetOf(e: Example): { y: number; w: number } {
  if (e.decision === 'rejected') return { y: 0, w: 0.5 };
  return { y: Math.max(0, Math.min(100, (e.final_score ?? 0) - (e.meaning_adjust ?? 0))), w: 1 };
}

/** Solves A x = b (A square) by Gaussian elimination with partial pivoting. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / (row[i] || 1e-12));
}

/** Weighted ridge regression on standardised features. */
export function fit(examples: Example[], lambda = LAMBDA): TrainedModel {
  const F = [...MODEL_FEATURES];
  const X = examples.map((e) => F.map((f) => Number(e.inputs[f] ?? 0)));
  const t = examples.map(targetOf);
  const W = t.reduce((a, v) => a + v.w, 0);
  const mean = F.map((_, j) => X.reduce((a, row, i) => a + row[j] * t[i].w, 0) / W);
  const std = F.map((_, j) => Math.sqrt(X.reduce((a, row, i) => a + t[i].w * (row[j] - mean[j]) ** 2, 0) / W) || 1);
  const Z = X.map((row) => row.map((v, j) => (v - mean[j]) / std[j]));
  const yMean = t.reduce((a, v) => a + v.y * v.w, 0) / W;
  const A = F.map((_, j) => F.map((__, k) => Z.reduce((a, z, i) => a + t[i].w * z[j] * z[k], 0) + (j === k ? lambda : 0)));
  const b = F.map((_, j) => Z.reduce((a, z, i) => a + t[i].w * z[j] * (t[i].y - yMean), 0));
  const weights = solve(A, b);
  return { features: F, mean, std, weights, intercept: yMean };
}

export function predictInputs(m: TrainedModel, inputs: Record<string, number>): number {
  let y = m.intercept;
  m.features.forEach((f, i) => { y += m.weights[i] * ((Number(inputs[f] ?? 0) - m.mean[i]) / (m.std[i] || 1)); });
  return Math.max(0, Math.min(100, Math.round(y)));
}

/** Mean absolute error over k folds, compared with the scores the live scorer gave. */
export function crossValidate(examples: Example[], k = 5): { modelMae: number; currentMae: number | null } {
  const folds = Array.from({ length: k }, (_, f) => examples.filter((_, i) => i % k === f));
  let err = 0, n = 0, cur = 0, cn = 0;
  folds.forEach((test, f) => {
    const train = folds.filter((_, g) => g !== f).flat();
    if (train.length < 3 || !test.length) return;
    const m = fit(train);
    for (const e of test) {
      const { y } = targetOf(e);
      err += Math.abs(predictInputs(m, e.inputs) - y); n++;
      if (typeof e.ai_score === 'number') { cur += Math.abs(e.ai_score - y); cn++; }
    }
  });
  return { modelMae: n ? err / n : NaN, currentMae: cn ? cur / cn : null };
}

async function loadFromDb(): Promise<Example[]> {
  const { query, pool } = await import('../server/db/index');
  const r = await query(`SELECT type, inputs, ai_score, final_score, meaning_adjust, decision FROM scorer_training_examples ORDER BY created_at`);
  await pool.end();
  return r.rows as Example[];
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => args.includes(name);
  const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

  const from = value('--from');
  const examples = from ? (JSON.parse(fs.readFileSync(from, 'utf8')) as Example[]) : await loadFromDb();
  const exportTo = value('--export');
  if (exportTo) {
    fs.writeFileSync(exportTo, JSON.stringify(examples, null, 2));
    console.log(`exported ${examples.length} examples → ${exportTo}`);
  }

  const approved = examples.filter((e) => e.decision === 'approved').length;
  console.log(`${examples.length} reviewed pages (${approved} approved, ${examples.length - approved} rejected)`);
  if (examples.length < MIN_EXAMPLES && !flag('--force')) {
    console.log(`Need at least ${MIN_EXAMPLES} to train (or pass --force). The hand-tuned scorer stays in use.`);
    return;
  }

  const cv = crossValidate(examples);
  console.log(`5-fold error: trained model ±${cv.modelMae.toFixed(1)} points` +
    (cv.currentMae === null ? '' : ` · current scorer ±${cv.currentMae.toFixed(1)} points`));
  if (cv.currentMae !== null && cv.modelMae >= cv.currentMae && !flag('--force')) {
    console.log('The trained model is not better than the current scorer yet. Nothing written (pass --force to write anyway).');
    return;
  }

  const model = fit(examples);
  const top = model.features.map((f, i) => [f, model.weights[i]] as const).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5);
  console.log('strongest signals:', top.map(([f, w]) => `${f} ${w >= 0 ? '+' : ''}${w.toFixed(1)}`).join(', '));

  if (flag('--dry-run')) return console.log('dry run: nothing written');
  const file = { version: 1, trainedAt: new Date().toISOString().slice(0, 10), examples: examples.length, model };
  fs.writeFileSync(OUT, JSON.stringify(file, null, 2) + '\n');
  console.log(`wrote ${path.relative(process.cwd(), OUT)}. Deploy to use it; press Re-score on a page to see new scores.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
