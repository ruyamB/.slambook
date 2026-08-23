import { Request, Response, NextFunction } from 'express';
import algosdk from 'algosdk';
import { query } from '../db/index';

const NONCE_TTL_MS = 10 * 60 * 1000;

export interface AuthenticatedRequest extends Request {
  user?: {
    walletAddress: string;
    authMethod: 'algorand_ed25519';
  };
}

interface SignedChallenge {
  address: string;
  message: string;
  signature: string;
}

function decodeChallengeToken(token: string): SignedChallenge | null {
  try {
    const payload = JSON.parse(Buffer.from(token, 'base64').toString('utf-8'));
    if (
      payload &&
      typeof payload.address === 'string' &&
      typeof payload.message === 'string' &&
      typeof payload.signature === 'string'
    ) {
      return payload;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Express Middleware: Verify Algorand Wallet Signature on Protected API Routes
 *
 * Requires a base64 Bearer token encoding { address, message, signature } where
 * `message` is a server-issued, unexpired, unused challenge (nonce) bound to the
 * wallet address. The Ed25519 signature over the exact message bytes is verified
 * with algosdk.verifyBytes. The nonce is invalidated after a successful verify
 * (single use). All failures are closed (401/400), never fall through.
 */
export async function requireWalletAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing or malformed Authorization header. Expected Bearer token.' });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const payload = decodeChallengeToken(token);

    if (!payload) {
      return res.status(400).json({
        error: 'Invalid token format. Expected base64-encoded { address, message, signature }. Request a challenge via POST /api/users/challenge.',
      });
    }

    const { address, message, signature } = payload;

    if (!algosdk.isValidAddress(address)) {
      return res.status(400).json({ error: 'Invalid Algorand wallet address in payload' });
    }

    let sigBytes: Buffer;
    try {
      sigBytes = Buffer.from(signature, 'base64');
    } catch {
      return res.status(400).json({ error: 'Signature is not valid base64' });
    }

    if (sigBytes.length !== 64) {
      return res.status(401).json({ error: 'Malformed signature: expected a 64-byte Ed25519 signature' });
    }

    // Verify cryptographic signature BEFORE touching the database
    let signatureValid = false;
    try {
      signatureValid = algosdk.verifyBytes(Buffer.from(message, 'utf-8'), sigBytes, address);
    } catch {
      return res.status(401).json({ error: 'Signature verification failed' });
    }

    if (!signatureValid) {
      return res.status(401).json({ error: 'Invalid Algorand wallet cryptographic signature' });
    }

    // Bind to a server-issued, live nonce contained in the signed message
    const stored = await query(
      'SELECT nonce, nonce_expires_at FROM users WHERE wallet_address = $1',
      [address]
    );

    if (stored.rowCount === 0 || !stored.rows[0].nonce) {
      return res.status(401).json({ error: 'No active authentication challenge for this wallet. Request one via POST /api/users/challenge.' });
    }

    const { nonce, nonce_expires_at: nonceExpiresAt } = stored.rows[0];

    if (!message.includes(nonce)) {
      return res.status(401).json({ error: 'Signed message does not contain the current server-issued nonce' });
    }

    if (!nonceExpiresAt || new Date(nonceExpiresAt).getTime() < Date.now()) {
      return res.status(401).json({ error: 'Authentication challenge expired. Request a new one.' });
    }

    // Single use: invalidate the nonce on success
    await query(
      'UPDATE users SET nonce = NULL, nonce_expires_at = NULL WHERE wallet_address = $1',
      [address]
    );

    req.user = {
      walletAddress: address,
      authMethod: 'algorand_ed25519',
    };

    return next();
  } catch (error: any) {
    console.error('Algorand Wallet Auth Verification Error:', error?.message);
    return res.status(401).json({
      error: 'Failed to verify Algorand wallet authorization',
    });
  }
}

export { NONCE_TTL_MS };
