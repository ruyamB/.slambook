import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import contributionsRouter from './routes/contributions.js';
import protectedRouter from './routes/protected.js';
import settlementsRouter from './routes/settlements.js';
import usersRouter from './routes/users.js';
import adminRouter from './routes/admin.js';
import statsRouter from './routes/stats.js';
import { query } from './db/index.js';
import { getTreasury, resolveApiBaseUrl } from './config/chain.js';
import { mountRewardResource } from './x402/rewardResource.js';
import { findPayableReward, recordSettlement } from './services/payout/index.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Trust the Vite dev proxy so express-rate-limit sees real client IPs
app.set('trust proxy', 1);

// Middleware
app.use(express.json({ limit: '1mb' }));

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
  res.setHeader('Access-Control-Expose-Headers', 'PAYMENT-REQUIRED, PAYMENT-RESPONSE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, PAYMENT-SIGNATURE');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Health check endpoint
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const dbCheck = await query('SELECT NOW() as db_time, current_database() as db_name');
    const base = resolveApiBaseUrl();
    return res.json({
      status: 'online',
      protocol: 'slambook',
      // 'ready' only when a treasury is configured and its x402 call has a usable URL.
      payouts: !getTreasury() ? 'no_treasury' : base.reachable ? 'ready' : 'misconfigured',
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
app.use('/api/stats', statsRouter);
app.use('/api/admin', adminRouter);

// ── x402 reward resource: the treasury pays contributors through a real x402 v2 exchange.
const treasury = getTreasury();
if (treasury) {
  const base = resolveApiBaseUrl();
  if (!base.reachable) console.error(`[payout] MISCONFIGURED: ${base.warning} Payouts will fail until this is fixed.`);
  else if (base.warning) console.warn(`[payout] ${base.warning}`);
}
if (treasury) {
  mountRewardResource(app, {
    treasuryAddress: treasury.address,
    findPayable: findPayableReward,
    onSettled: recordSettlement,
  });
} else {
  console.warn('[x402] TREASURY_MNEMONIC is not set - approvals will fail to pay until it is configured.');
}

// Start server (skip when running as Vercel serverless function)
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`⚡ Slambook Neon Backend running on http://localhost:${PORT}`);
  });
}

export default app;
