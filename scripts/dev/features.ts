// DEV: print measured features and the visual score for photos.
//   npx tsx scripts/dev/features.ts [--type marginalia|pages|memory] <img...>
import fs from 'node:fs';
import { extractFeatures } from '../../server/services/vision/features';
import { scoreFeatures } from '../../server/services/vision/score';
import type { ContributionType } from '../../server/services/reward';

const args = process.argv.slice(2);
const ti = args.indexOf('--type');
const type = (ti >= 0 ? args.splice(ti, 2)[1] : 'marginalia') as ContributionType;
for (const f of args) {
  const t = Date.now();
  const feat = await extractFeatures(fs.readFileSync(f));
  const s = scoreFeatures(feat, type);
  console.log(`\n${f.split(/[\/]/).pop()} · ${type} · ${Date.now() - t}ms → ${s.overall}/100 [${s.flags.join(', ')}]`);
  for (const [k, v] of Object.entries(s.dimensions)) console.log(`  ${k.padEnd(16)} ${String(v?.score).padStart(4)}  ${v?.reason}`);
  if (process.env.SHOW_FEATURES) console.log(JSON.stringify(feat));
}
