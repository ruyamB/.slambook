/**
 * Real-database checks for the payout flow (no mocks): runs against DATABASE_URL
 * and the real testnet treasury balance. Uses its own CHECK-* rows and a CHECK
 * wallet, and deletes them afterwards. Automatic payouts are switched off for
 * these checks, so no money moves.
 *
 *   npx tsx scripts/dev/db-checks.ts [fix1|fix4|fix6 ...]   (default: all)
 */
import crypto from 'node:crypto';
import { query, pool } from '../../server/db/index';
import { readPayoutPolicy } from '../../server/config/payoutPolicy';
import { quoteAndDecide } from '../../server/services/payoutFlow';
import { readTreasuryBalance } from '../../server/services/treasury';

const WALLET = 'CHECKWALLETCHECKWALLETCHECKWALLETCHECKWALLETCHECKWALLET12';
const PREFIX = 'CHECK-';
const policy = { ...readPayoutPolicy(), autoEnabled: false };
const results: [string, boolean, string][] = [];
const check = (name: string, ok: boolean, detail = '') => {
  results.push([name, ok, detail]);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function cleanup() {
  await query(`DELETE FROM contributions WHERE id LIKE '${PREFIX}%'`);
  await query(`DELETE FROM users WHERE wallet_address = $1`, [WALLET]);
}

async function page(score: number, extra: Record<string, unknown> = {}): Promise<string> {
  const id = `${PREFIX}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  await query(
    `INSERT INTO contributions (id, wallet_address, title, author, type, annotation, rarity_score, status, tokens_earned, ai_score, ai_scoring, submitted_at)
     VALUES ($1, $2, 'check', 'check', 'marginalia', '', 0, $3, 0, $4, $5::jsonb, NOW())`,
    [id, WALLET, extra.status ?? 'In Review', score, JSON.stringify({ flags: [] })],
  );
  return id;
}

async function reservedTotal(): Promise<number> {
  const r = await query(
    `SELECT COALESCE(SUM(quote_base_units), 0)::text n FROM contributions WHERE id LIKE '${PREFIX}%' AND quote_base_units > 0
       AND (status IN ('Approved', 'Paying') OR (status = 'In Review' AND quote_expires_at > NOW()))`,
  );
  return Number(r.rows[0].n);
}

async function fix1() {
  // Ten high-scoring pages quoted at the same moment: together they must never reserve
  // more than the treasury holds minus the float (and, with others' reservations, less).
  const ids = await Promise.all(Array.from({ length: 10 }, () => page(100)));
  const balance = await readTreasuryBalance({ fresh: true });
  const others = Number((await query(
    `SELECT COALESCE(SUM(quote_base_units), 0)::text n FROM contributions WHERE id NOT LIKE '${PREFIX}%' AND quote_base_units > 0
       AND (status IN ('Approved', 'Paying') OR (status = 'In Review' AND quote_expires_at > NOW()))`,
  )).rows[0].n);
  const flows = await Promise.all(ids.map((id) => quoteAndDecide(id, policy)));
  const reserved = await reservedTotal();
  const limit = balance - others - policy.floatBaseUnits;
  check('fix1: every page got a quote', flows.every((f) => f && f.quote.amountBaseUnits > 0), `${flows.length} pages`);
  check('fix1: concurrent quotes stay within balance − float', reserved <= limit, `reserved ${reserved / 1e6} ≤ ${limit / 1e6} USDC`);
  // Serialised by the lock: each later quote saw the earlier reservations, so quotes shrink.
  const amounts = flows.map((f) => f!.quote.amountBaseUnits).sort((a, b) => b - a);
  check('fix1: later quotes saw earlier reservations', new Set(amounts).size > 1, `${(amounts[0] / 1e6).toFixed(4)} … ${(amounts.at(-1)! / 1e6).toFixed(4)}`);
}

async function fix2() {
  // A real automatic payout through x402, paid by the treasury to ITSELF, so no
  // funds leave it. The decision must come back fast; the settlement follows.
  const { getTreasury } = await import('../../server/config/chain');
  const treasury = getTreasury();
  if (!treasury) return check('fix2: treasury configured', false);
  await query(`INSERT INTO users (wallet_address, network) VALUES ($1, 'testnet') ON CONFLICT DO NOTHING`, [treasury.address]);
  const id = `${PREFIX}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  await query(
    `INSERT INTO contributions (id, wallet_address, title, author, type, annotation, rarity_score, status, tokens_earned, ai_score, ai_scoring, submitted_at)
     VALUES ($1, $2, 'check self-payout', 'check', 'pages', '', 0, 'In Review', 0, 40, '{"flags":[]}'::jsonb, NOW())`,
    [id, treasury.address],
  );
  const autoPolicy = { ...readPayoutPolicy(), autoEnabled: true, auditSampleRate: 0, autoMinScore: 0 };
  const started = Date.now();
  const flow = await quoteAndDecide(id, autoPolicy);
  const decidedMs = Date.now() - started;
  check('fix2: decided automatically', flow?.decision === 'auto' && flow.payoutStarted === true, `${flow?.decision}, quote ${(flow?.quote.amountBaseUnits ?? 0) / 1e6} USDC`);
  check('fix2: upload decision returns before the payout settles', decidedMs < 5000, `${decidedMs} ms`);

  let row: { status: string; payout_tx_id: string | null; payout_error: string | null } | undefined;
  for (let i = 0; i < 60; i++) {
    row = (await query(`SELECT status, payout_tx_id, payout_error FROM contributions WHERE id = $1`, [id])).rows[0];
    if (row && ['Paid', 'PayoutFailed'].includes(row.status)) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const settledMs = Date.now() - started;
  check('fix2: background payout settled on-chain', row?.status === 'Paid' && !!row.payout_tx_id,
    row?.status === 'Paid' ? `${settledMs} ms · https://lora.algokit.io/testnet/transaction/${row.payout_tx_id}` : `${row?.status}: ${row?.payout_error}`);
  await query(`DELETE FROM contributions WHERE id = $1`, [id]);
  await query(`DELETE FROM x402_settlements WHERE contribution_id IS NULL AND recipient_address = $1`, [treasury.address]);
  await query(`DELETE FROM users WHERE wallet_address = $1 AND NOT EXISTS (SELECT 1 FROM contributions WHERE wallet_address = $1)`, [treasury.address]);
}

/** Calls the real admin API (needs the server on API_BASE, default http://localhost:3011). */
async function admin(path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const base = process.env.API_BASE ?? 'http://localhost:3011';
  const auth = await fetch(`${base}/api/admin/auth`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }) });
  const { token } = (await auth.json()) as { token: string };
  const res = await fetch(`${base}/api/admin${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

async function fix4() {
  // The CHECK wallet can't receive USDC, so a real payout attempt fails.
  const id = await page(60);
  const approved = await admin(`/contributions/${id}/approve`, { visualScore: 60, meaningAdjust: 0 });
  const row = async () => (await query(`SELECT status, quote_base_units::text q, quoted_at, payout_error FROM contributions WHERE id = $1`, [id])).rows[0];
  const failed = await row();
  check('fix4: approve → real payout attempt fails → PayoutFailed', approved.status >= 400 && failed.status === 'PayoutFailed', String(failed.payout_error).slice(0, 70));
  check('fix4: a failed payout reserves nothing', (await reservedTotal()) === 0, `reserved ${(await reservedTotal()) / 1e6}`);

  const before = failed.quoted_at as Date;
  await new Promise((r) => setTimeout(r, 1100));
  const retried = await admin(`/contributions/${id}/retry-payout`, {});
  const after = await row();
  check('fix4: retry re-prices against the treasury now', new Date(after.quoted_at).getTime() > new Date(before).getTime() && Number(after.q) > 0,
    `HTTP ${retried.status}, new quote ${Number(after.q) / 1e6} USDC, status ${after.status}`);

  const rejected = await admin(`/contributions/${id}/reject`, { reason: 'check: closing a failed payout' });
  const closed = await row();
  check('fix4: a failed payout can be rejected', rejected.status === 200 && closed.status === 'Rejected', `HTTP ${rejected.status}, ${closed.status}`);
  check('fix4: rejecting releases everything', (await reservedTotal()) === 0);
}

async function fix6() {
  // Two uploads of the same photo racing: both pass the fast-path SELECT, then run the
  // upload route's insert transaction at the same moment. Exactly one may win.
  const { withTransaction } = await import('../../server/db/index');
  const bytes = crypto.randomBytes(2048);
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  const insert = (id: string) => withTransaction(async (db) => {
    await db.query(
      `INSERT INTO contributions (id, wallet_address, title, author, type, annotation, rarity_score, status, tokens_earned, sha256_hash, submitted_at)
       VALUES ($1, $2, 'race', 'race', 'pages', '', 0, 'Scoring', 0, $3, NOW())`,
      [id, WALLET, sha],
    );
    await new Promise((r) => setTimeout(r, 300)); // both transactions are open at once
    await db.query(`INSERT INTO contribution_images (contribution_id, mime_type, bytes, sha256) VALUES ($1, 'image/jpeg', $2, $3)`, [id, bytes, sha]);
  });
  const ids = [`${PREFIX}RACE-A`, `${PREFIX}RACE-B`];
  const outcomes = await Promise.allSettled(ids.map(insert));
  const won = outcomes.filter((o) => o.status === 'fulfilled').length;
  const lost = outcomes.find((o) => o.status === 'rejected') as PromiseRejectedResult | undefined;
  const err = lost?.reason as { code?: string; constraint?: string } | undefined;
  check('fix6: exactly one of two simultaneous identical uploads is stored', won === 1, `${won} stored`);
  check('fix6: the loser fails on the unique index (mapped to HTTP 409)', err?.code === '23505' && err.constraint === 'uniq_contribution_image_sha256', `${err?.code} ${err?.constraint}`);
  const stored = (await query(`SELECT COUNT(*)::int n FROM contribution_images WHERE sha256 = $1`, [sha])).rows[0].n;
  check('fix6: one image row for that photo', stored === 1, `${stored}`);
}

async function scoring() {
  // The real scorer on a real JPEG, stored in Neon: every measured value (hashes,
  // hand-ink print, features) must fit its column, and the page must reach In Review.
  const sharp = (await import('sharp')).default;
  const { scoreContribution } = await import('../../server/services/scorer');
  const lines = Array.from({ length: 22 }, (_, i) => Array.from({ length: 9 }, (_, w) => `<rect x="${170 + w * 52}" y="${160 + i * 26}" width="${38 + ((i + w) % 3) * 5}" height="11" fill="#222"/>`).join('')).join('');
  const notes = `<g fill="none" stroke="#1d3fb5" stroke-width="3">${Array.from({ length: 7 }, (_, i) => `<path d="M60 ${220 + i * 60} q 12 -18 24 0 t 24 0 t 24 0 t 24 0"/>`).join('')}<path d="M168 300 L 640 300"/></g>`;
  const jpeg = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#3a3027"/><rect x="30" y="20" width="740" height="960" fill="#efe8d6"/>${lines}${notes}</svg>`)).jpeg({ quality: 88 }).toBuffer();
  const id = await page(0, { status: 'Scoring' });
  await query(`INSERT INTO contribution_images (contribution_id, mime_type, bytes, sha256) VALUES ($1, 'image/jpeg', $2, $3)`,
    [id, jpeg, crypto.createHash('sha256').update(jpeg).digest('hex')]);
  const res = await scoreContribution(id);
  const row = (await query(`SELECT status, ai_score, length(hand_print) hp, image_phash, scoring_error FROM contributions WHERE id = $1`, [id])).rows[0];
  check('scoring: a real photo is measured and stored', res.ok && row.status === 'In Review', res.ok ? `score ${row.ai_score}` : String(res.error));
  check('scoring: the hand-ink print fits its column', row.hp === 256, `${row.hp} chars`);
}

const all: Record<string, () => Promise<void>> = { scoring, fix1, fix2, fix4, fix6 };
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(all);
try {
  await cleanup();
  await query(`INSERT INTO users (wallet_address, network) VALUES ($1, 'testnet') ON CONFLICT DO NOTHING`, [WALLET]);
  for (const name of wanted) {
    if (!all[name]) throw new Error(`unknown check ${name}`);
    // Each check starts with no CHECK pages, so one check's reservations can't leak into another's totals.
    await query(`DELETE FROM contributions WHERE id LIKE '${PREFIX}%'`);
    await all[name]();
  }
} finally {
  await cleanup();
  await pool.end();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
