import { Router, Response } from 'express';
import { requireWalletAuth, AuthenticatedRequest } from '../middleware/auth.js';
import { signTransactionSchema } from '../validation.js';

const router = Router();

/**
 * Protected Route: Provisions / fetches user profile for Algorand Wallets
 */
router.get('/profile', requireWalletAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { walletAddress, authMethod } = req.user!;

  return res.json({
    message: 'Authenticated successfully with Algorand Wallet',
    user: {
      walletAddress,
      network: 'Algorand',
      authMethod,
    },
    security: {
      keyStorage: 'Non-custodial. Private keys held exclusively in your Algorand wallet (Pera, Defly, Lute).',
      signatureVerified: true,
    },
  });
});

/**
 * Sensitive Wallet Transaction Pre-execution Check
 */
router.post('/sign-transaction', requireWalletAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = signTransactionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request body' });
  }

  let amount = 0n;
  try {
    amount = BigInt(parsed.data.amountInMicroAlgos ?? 0);
  } catch {
    return res.status(400).json({ error: 'amountInMicroAlgos must be an integer value' });
  }
  if (amount < 0n) {
    return res.status(400).json({ error: 'amountInMicroAlgos must be non-negative' });
  }

  const VALUE_THRESHOLD = 10000000n; // 10.0 ALGO threshold in microAlgos

  if (amount > VALUE_THRESHOLD) {
    return res.json({
      highValueWarning: true,
      reason: 'Transaction value exceeds 10.0 ALGO threshold. Confirmation required in Algorand wallet.',
    });
  }

  return res.json({
    highValueWarning: false,
    status: 'Approved for client-side signing via Algorand Wallet (Pera/Defly/Lute)',
  });
});

export default router;
