/**
 * DEV ONLY: a stand-in API with SYNTHETIC fixtures so the UI can be viewed
 * without Postgres, a treasury or the scorer. Never deploy this.
 *   npx tsx scripts/mock-api.ts   (listens on :3002; start Vite with API_PROXY_TARGET=http://localhost:3002)
 * Then open http://localhost:5173/dashboard?demoWallet=<58-char address>
 */
import express from 'express';

const W = 'DEMO7Q2XKZ3VJ5H6Y4N8M2P7R3S9T5U6W8X4Y2Z3A5B7C9D2E4F6G8H3';
const dims = (s: number[]) => Object.fromEntries(
  ['handwriting', 'effort', 'margins', 'visualCharacter', 'temporalDepth', 'photoQuality']
    .map((k, i) => [k, { score: s[i], reason: `synthetic measurement for ${k}` }]),
);
const features = { handInk: 0.0135, marginInk: 0.0169, colourFamilies: 2, underlines: 1, faintInk: 0.0007, yellowing: 0.45, printRegularity: 0.75, photoQuality: 0.94 };
const now = Date.now();
const rows = [
  { id: 'SB-DEMO-0001', title: 'The Great Gatsby', author: 'F. Scott Fitzgerald', type: 'marginalia', status: 'Scoring', aiScore: null, finalScore: null, dims: null },
  { id: 'SB-DEMO-0002', title: 'Calculus, 3rd ed.', author: 'Spivak', type: 'pages', status: 'In Review', aiScore: 68, finalScore: null, dims: dims([5.3, 3.6, 6.9, 8.5, 4.7, 9.4]) },
  { id: 'SB-DEMO-0003', title: 'Letters to a Young Poet', author: 'Rilke', type: 'memory', status: 'Paid', aiScore: 79, finalScore: 82, dims: dims([7.8, 4.2, 6.1, 5, 8.8, 9]), tx: 'DEMOTXID7Q2XKZ3VJ5H6Y4N8M2P7R3S9T5U6W8X4Y2Z3A5B7C9D2E4', reward: '984000' },
  { id: 'SB-DEMO-0004', title: 'Untitled page', author: 'Unknown', type: 'pages', status: 'Rejected', aiScore: 4, finalScore: null, dims: dims([0, 0, 0, 0, 0, 9.6]), reject: 'Only printed text on this page, no handwriting.' },
].map((r, i) => ({ ...r, submittedAt: new Date(now - i * 86400000).toISOString() }));

const pub = (r: (typeof rows)[number]) => ({
  id: r.id, walletAddress: W, title: r.title, author: r.author, type: r.type, annotation: '', status: r.status,
  score: r.finalScore ?? r.aiScore, aiScore: r.aiScore, finalScore: r.finalScore, dimensions: r.dims,
  rewardBaseUnits: r.reward ?? null, payoutTxId: r.tx ?? null, rejectReason: r.reject ?? null,
  submittedAt: r.submittedAt, updatedAt: r.submittedAt,
});

const page = (title: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
<rect width="600" height="800" fill="#efe8d6"/>${Array.from({ length: 22 }, (_, i) => `<rect x="70" y="${80 + i * 28}" width="${380 - (i % 4) * 30}" height="9" fill="#8a8170"/>`).join('')}
<text x="470" y="150" font-family="cursive" font-size="26" fill="#2340b0" transform="rotate(-12 470 150)">yes!!</text>
<text x="60" y="760" font-family="cursive" font-size="22" fill="#2340b0">SYNTHETIC · ${title}</text>
<path d="M70 300 q 160 14 320 0" stroke="#2340b0" stroke-width="3" fill="none"/></svg>`;

const app = express();
app.use(express.json());
app.get('/api/contributions', (_q, s) => s.json({ success: true, contributions: rows.map(pub) }));
app.get('/api/contributions/:id/image', (q, s) => s.type('image/svg+xml').send(page(String(q.params.id))));
app.post('/api/users/connect', (_q, s) => s.json({ success: true }));
app.post('/api/admin/auth', (_q, s) => s.json({ success: true, token: 'demo' }));
app.get('/api/admin/contributions', (_q, s) => s.json({
  success: true,
  contributions: rows.map((r) => ({ ...pub(r), aiScoring: r.dims ? { model: 'visual-v1 (hand-tuned) · synthetic', dimensions: r.dims, features, flags: r.id === 'SB-DEMO-0002' ? ['low_confidence'] : [] } : null, meaningAdjust: r.id === 'SB-DEMO-0003' ? 6 : null, scoringError: null, payoutError: null })),
  counts: rows.reduce((a: Record<string, number>, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {}),
  reward: { usdcPerPoint: 0.01, multipliers: { pages: 1, marginalia: 1.45, memory: 1.2 } },
  treasury: { address: W, network: 'algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDe' },
}));
app.get('/api/admin/contributions/:id/image', (q, s) => s.type('image/svg+xml').send(page(String(q.params.id))));
app.post('/api/admin/contributions/:id/:action', (q, s) => s.json({ ok: true, paid: true, amountBaseUnits: '680000', action: q.params.action }));
const port = Number(process.env.MOCK_PORT || 3002);
app.listen(port, () => console.log(`mock api on :${port} (synthetic data)`));
