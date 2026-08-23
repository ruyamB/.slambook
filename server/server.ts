import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import contributionsRouter from './routes/contributions';
import protectedRouter from './routes/protected';
import settlementsRouter from './routes/settlements';
import usersRouter from './routes/users';
import adminRouter from './routes/admin';
import x402Router from './routes/x402';
import { query } from './db/index';
import algosdk from 'algosdk';
import { paymentMiddleware, x402ResourceServer } from '@x402/express';
import { ExactAvmScheme } from '@x402/avm/exact/server';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { declareDiscoveryExtension } from '@x402/extensions/bazaar';

dotenv.config();

const ALGORAND_TESTNET = 'algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=';

const facilitator = new HTTPFacilitatorClient({
  url: process.env.FACILITATOR_URL || 'https://facilitator.goplausible.xyz',
});

const x402Server = new x402ResourceServer(facilitator).register(
  ALGORAND_TESTNET,
  new ExactAvmScheme(),
);

const app = express();
const PORT = process.env.PORT || 3001;

// Trust the Vite dev proxy so express-rate-limit sees real client IPs
app.set('trust proxy', 1);

// Middleware
app.use(express.json());

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Stricter limit for challenge issuance (prevents nonce-storage flooding)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later.' },
});

// Strict limit for admin password attempts
const adminAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many admin login attempts, please try again later.' },
});

// CORS for local development
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'X-PAYMENT-REQUIRED, X-PAYMENT-RESPONSE, payment-required, payment');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-wallet-address, X-PAYMENT, X-PAYMENT-REQUIRED, X-PAYMENT-RESPONSE, payment, payment-required');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Health check endpoint
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const dbCheck = await query('SELECT NOW() as db_time, current_database() as db_name');
    return res.json({
      status: 'online',
      protocol: 'slambook',
      database: {
        connected: true,
        dbName: dbCheck.rows[0].db_name,
        dbTime: dbCheck.rows[0].db_time,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'degraded',
      database: {
        connected: false,
        error: err.message,
      },
    });
  }
});

// Mount Routes
app.use('/api', apiLimiter);
app.use('/api/users/challenge', authLimiter);
app.use('/api/admin/auth', adminAuthLimiter);
app.use('/api/users', usersRouter);
app.use('/api/contributions', contributionsRouter);
app.use('/api/protected', protectedRouter);
app.use('/api/settlements', settlementsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/x402', x402Router);

// ── Facilitator-backed X402 paywall (shows in https://facilitator.goplausible.xyz/dashboard/transactions)
// Any tx here appears in the facilitator's history. Price is $0.01 USDC (asset 10458941, 6 decimals).
// Discovery extension makes the resource auto-appear in /discovery/resources after first paid fetch.
const facilitatorPayTo = (() => {
  if (process.env.AVM_ADDRESS) return process.env.AVM_ADDRESS;
  if (process.env.ESCROW_MNEMONIC) {
    try {
      return algosdk.mnemonicToSecretKey(process.env.ESCROW_MNEMONIC).addr.toString();
    } catch {
      return undefined;
    }
  }
  return undefined;
})();

if (facilitatorPayTo) {
  app.use(
    paymentMiddleware(
      {
        'GET /api/paid/:id': {
          accepts: [
            {
              scheme: 'exact',
              network: ALGORAND_TESTNET,
              price: '$0.01',
              payTo: facilitatorPayTo,
            },
          ],
          description: 'Slambook premium marginalia via GoPlausible facilitator',
          extensions: {
            ...declareDiscoveryExtension({
              output: { example: { ok: true, premium: 'marginalia' } },
            }),
          },
        },
      },
      x402Server,
    ),
  );

  // The actual resource — only reached after facilitator verifies payment
  app.get('/api/paid/:id', async (req, res) => {
    const { id } = req.params;
    const r = await query(
      `SELECT id, title, author, type, annotation, rarity_score as "rarityScore", status, tokens_earned as "tokensEarned" FROM contributions WHERE id = $1`,
      [id],
    );
    if (r.rowCount === 0) return res.status(404).json({ error: 'Contribution not found' });
    res.json({ ok: true, premium: r.rows[0], facilitator: 'goplausible', network: ALGORAND_TESTNET });
  });
}

// Start server (skip when running as Vercel serverless function)
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`⚡ Slambook Neon Backend running on http://localhost:${PORT}`);
  });
}

export default app;
