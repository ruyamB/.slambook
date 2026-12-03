import { Router, Request, Response } from 'express';
import algosdk from 'algosdk';
import crypto from 'crypto';
import { z } from 'zod';
import { query } from '../db/index.js';
import { walletAddressSchema, challengeSchema } from '../validation.js';
import { NONCE_TTL_MS, requireWalletAuth, issueSessionToken, type AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

function parseBody(schema: z.ZodTypeAny, req: Request, res: Response): unknown | null {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      error: 'Invalid request body',
      details: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return null;
  }
  return result.data;
}

/**
 * POST /api/users/challenge
 * Issues a single-use, time-limited sign-in challenge (nonce) bound to a wallet.
 * The client signs the returned `message` bytes and sends them as a base64
 * Bearer token to protected routes.
 */
router.post('/challenge', async (req: Request, res: Response) => {
  try {
    const data = parseBody(challengeSchema, req, res);
    if (!data) return;

    const { walletAddress } = data as z.infer<typeof challengeSchema>;

    // Upsert user and store fresh nonce
    await query(`
      INSERT INTO users (wallet_address, network, created_at, last_seen_at, nonce, nonce_expires_at)
      VALUES ($1, COALESCE($2, 'mainnet'), NOW(), NOW(), $3, NOW() + make_interval(secs => $4))
      ON CONFLICT (wallet_address)
      DO UPDATE SET
        last_seen_at = NOW(),
        network = COALESCE(EXCLUDED.network, users.network),
        nonce = EXCLUDED.nonce,
        nonce_expires_at = EXCLUDED.nonce_expires_at;
    `, [walletAddress, (data as any).network ?? null, crypto.randomBytes(24).toString('hex'), NONCE_TTL_MS / 1000]);

    const nonceResult = await query(
      'SELECT nonce FROM users WHERE wallet_address = $1',
      [walletAddress]
    );
    const nonce = nonceResult.rows[0].nonce;

    const message = [
      'Welcome to Slambook!',
      '',
      'Sign this cryptographic challenge to authenticate your Algorand wallet session.',
      '',
      `Wallet: ${walletAddress}`,
      `Nonce: ${nonce}`,
      `Issued: ${new Date().toISOString()}`,
    ].join('\n');

    return res.json({
      success: true,
      message,
      expiresInMs: NONCE_TTL_MS,
    });
  } catch (error: any) {
    console.error('Error issuing Algorand auth challenge:', error);
    return res.status(500).json({ error: 'Failed to issue authentication challenge' });
  }
});

// POST /api/users/connect
// Records a wallet connection (1 user = 1 entry). Unauthenticated by design:
// it only upserts public profile metadata keyed by the validated address.
router.post('/connect', async (req: Request, res: Response) => {
  try {
    const data = parseBody(walletAddressSchema, req, res);
    if (!data) return;

    const { walletAddress, network: targetNetwork } = data as z.infer<typeof walletAddressSchema>;

    // Check if user already exists
    const existingUser = await query(
      'SELECT wallet_address, network, created_at, last_seen_at FROM users WHERE wallet_address = $1',
      [walletAddress]
    );

    const isNewUser = existingUser.rowCount === 0;

    // Upsert 1 user = 1 entry
    const result = await query(`
      INSERT INTO users (wallet_address, network, created_at, last_seen_at)
      VALUES ($1, $2, NOW(), NOW())
      ON CONFLICT (wallet_address)
      DO UPDATE SET
        last_seen_at = NOW(),
        network = EXCLUDED.network
      RETURNING
        wallet_address as "walletAddress",
        network,
        created_at as "createdAt",
        last_seen_at as "lastSeenAt";
    `, [walletAddress, targetNetwork]);

    console.log(`[Neon DB User Connect] ${isNewUser ? 'Created new Algorand user:' : 'Updated existing Algorand user:'} ${walletAddress}`);

    return res.status(isNewUser ? 201 : 200).json({
      success: true,
      isNewUser,
      user: result.rows[0],
    });
  } catch (error: any) {
    console.error('Error recording Algorand user connection in Neon DB:', error);
    return res.status(500).json({ error: 'Failed to record user wallet connection' });
  }
});

// GET /api/users/:walletAddress
/**
 * POST /api/users/session  (signed-challenge auth)
 * Trades one wallet signature for a 12-hour session token.
 */
router.post('/session', requireWalletAuth, (req: AuthenticatedRequest, res: Response) => {
  return res.json({ success: true, ...issueSessionToken(req.user!.walletAddress) });
});

router.get('/:walletAddress', async (req: Request, res: Response) => {
  try {
    const { walletAddress } = req.params;
    const trimmedWallet = String(walletAddress).trim();

    if (!algosdk.isValidAddress(trimmedWallet)) {
      return res.status(400).json({ error: 'Invalid Algorand address parameter' });
    }

    const userResult = await query(`
      SELECT
        u.wallet_address as "walletAddress",
        u.network,
        u.created_at as "createdAt",
        u.last_seen_at as "lastSeenAt",
        COUNT(c.id)::int as "totalContributions",
        COALESCE(SUM(c.tokens_earned), 0)::int as "totalTokensEarned"
      FROM users u
      LEFT JOIN contributions c ON c.wallet_address = u.wallet_address
      WHERE u.wallet_address = $1
      GROUP BY u.wallet_address, u.network, u.created_at, u.last_seen_at;
    `, [trimmedWallet]);

    if (userResult.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json({
      success: true,
      user: userResult.rows[0],
    });
  } catch (error: any) {
    console.error('Error fetching Algorand user profile from Neon DB:', error);
    return res.status(500).json({ error: 'Failed to fetch user' });
  }
});

export default router;
