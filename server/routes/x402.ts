import { Router, Request, Response } from 'express';
import { query } from '../db/index';
import algosdk from 'algosdk';

const router = Router();

const INDEXER_URL = process.env.ALGORAND_TESTNET_INDEXER_URL || 'https://testnet-idx.algonode.cloud';
const ALGOD_URL = process.env.ALGORAND_TESTNET_ALGOD_URL || 'https://testnet-api.algonode.cloud';

/**
 * Spec-compliant X402 resource paywall for Algorand.
 *
 * GET /api/x402/contributions/:id
 *   Without X-PAYMENT → 402 + JSON `accepts` + `PAYMENT-REQUIRED` header.
 *   With X-PAYMENT (base64 JSON { txId, network }) → verify on-chain and return 200.
 *
 * This follows https://www.x402.org — scheme "exact", network "algorand-testnet",
 * asset ALGO (native). Payment is a real Algorand pay txn from the consumer
 * to the contributor's wallet. The indexer is the facilitator's verify step.
 */

interface XPaymentPayload {
  txId?: string;
  txid?: string;
  transactionId?: string;
  network?: string;
}

function decodeXPayment(header: string | undefined): XPaymentPayload | null {
  if (!header) return null;
  try {
    // X-PAYMENT is base64url/base64 JSON per spec
    const normalized = header.trim().replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const json = Buffer.from(padded, 'base64').toString('utf-8');
    return JSON.parse(json);
  } catch {
    // Fallback: header is raw txId
    if (header.trim().length >= 40) return { txId: header.trim() };
    return null;
  }
}

async function fetchIndexerTx(txId: string): Promise<any | null> {
  try {
    const res = await fetch(`${INDEXER_URL}/v2/transactions/${txId}`);
    if (!res.ok) return null;
    const data: any = await res.json();
    return data.transaction ?? data;
  } catch {
    return null;
  }
}

async function fetchAlgodPending(txId: string): Promise<any | null> {
  try {
    const algod = new algosdk.Algodv2('', ALGOD_URL, '');
    const info: any = await (algod as any).pendingTransactionInformation(txId).do();
    if (info['confirmed-round'] || info.confirmedRound) return info;
    return null;
  } catch {
    return null;
  }
}

router.get('/contributions/:id', async (req: Request, res: Response) => {
  const { id } = req.params;

  const contrib = await query(
    `SELECT id, wallet_address as "walletAddress", title, author, type, annotation, rarity_score as "rarityScore", status, tokens_earned as "tokensEarned", submitted_at as "submittedAt" FROM contributions WHERE id = $1`,
    [id]
  );

  if (contrib.rowCount === 0) {
    return res.status(404).json({ error: 'Contribution not found' });
  }

  const c = contrib.rows[0];

  // Only approved/settled contributions are gated behind the paywall for consumption
  // Pending/Validated are not yet for sale
  if (!['Approved', 'X402 Settled', 'Term Sheet Issued', 'Validated'].includes(c.status)) {
    return res.status(403).json({ error: `Contribution not available for X402 access (status: ${c.status})` });
  }

  const requiredMicroAlgos = Math.max(100000, Number(c.tokensEarned) * 1000);
  const resourceUrl = `${req.protocol}://${req.get('host')}/api/x402/contributions/${id}`;

  const xPaymentHeader = (req.headers['x-payment'] as string) || (req.headers['x-payment-required'] as string) || undefined;
  const payload = decodeXPayment(xPaymentHeader);

  if (!payload?.txId && !payload?.txid && !payload?.transactionId) {
    // No payment — return spec-compliant 402
    const accepts = [
      {
        scheme: 'exact',
        network: 'algorand-testnet',
        maxAmountRequired: String(requiredMicroAlgos),
        resource: resourceUrl,
        description: `Access to "${c.title}" — verified marginalia`,
        mimeType: 'application/json',
        payTo: c.walletAddress,
        maxTimeoutSeconds: 300,
        asset: 'ALGO',
        extra: { contributor: c.walletAddress, contributionId: id },
      },
    ];

    res.setHeader('X-PAYMENT-REQUIRED', Buffer.from(JSON.stringify({ x402Version: 1, accepts })).toString('base64'));
    return res.status(402).json({
      x402Version: 1,
      error: 'X-PAYMENT header is required',
      accepts,
    });
  }

  const txId = (payload.txId || payload.txid || payload.transactionId)!;

  // Verify on-chain: must be a confirmed pay txn to the contributor for at least the required amount
  let tx: any = await fetchIndexerTx(txId);
  if (!tx) tx = await fetchAlgodPending(txId);

  if (!tx) {
    return res.status(402).json({
      x402Version: 1,
      error: 'Payment not found or not yet confirmed',
      accepts: undefined,
    });
  }

  // Normalize indexer vs algod shapes
  const receiver: string | undefined = tx['payment-transaction']?.receiver ?? tx.receiver ?? tx.txn?.txn?.rcv;
  const amount: number | string | undefined = tx['payment-transaction']?.amount ?? tx.amount ?? tx.txn?.txn?.amt;
  const sender: string | undefined = tx.sender ?? tx.txn?.txn?.snd;

  // Algorand addresses are 58-char base32; amount comes as integer microAlgos
  const amountNum = Number(amount ?? 0);

  // Basic facilitator checks
  if (receiver && receiver !== c.walletAddress) {
    return res.status(402).json({ x402Version: 1, error: `Payment receiver mismatch (expected ${c.walletAddress})` });
  }
  if (amountNum < requiredMicroAlgos) {
    return res.status(402).json({
      x402Version: 1,
      error: `Insufficient payment: got ${amountNum} microAlgos, required ${requiredMicroAlgos}`,
    });
  }

  // Payment verified — return the resource + X-PAYMENT-RESPONSE per spec
  const paymentResponse = Buffer.from(JSON.stringify({ x402Version: 1, txId, network: 'algorand-testnet', payer: sender })).toString('base64');
  res.setHeader('X-PAYMENT-RESPONSE', paymentResponse);

  // Log the access (optional settlement ledger for paywall hits)
  try {
    const existing = await query(`SELECT id FROM x402_settlements WHERE tx_id = $1`, [txId]);
    if ((existing.rowCount ?? 0) === 0) {
      await query(
        `INSERT INTO x402_settlements (contribution_id, recipient_address, amount_microalgos, amount_algo, tx_id, network, status)
         VALUES ($1, $2, $3, $4, $5, 'completed')`,
        [id, c.walletAddress, amountNum, amountNum / 1e6, 'testnet', txId]
      );
    }
  } catch {
    // non-fatal
  }

  return res.json({
    x402Version: 1,
    success: true,
    resource: c,
    payment: { txId, amount: amountNum, receiver, sender },
  });
});

export default router;
