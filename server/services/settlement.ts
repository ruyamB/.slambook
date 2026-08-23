import algosdk from 'algosdk';
import crypto from 'crypto';
import { query } from '../db/index';
import { payRewardViaFacilitator } from './facilitatorReward';

const ALGOD_URLS: Record<'mainnet' | 'testnet', string> = {
  mainnet: process.env.ALGORAND_MAINNET_ALGOD_URL || 'https://mainnet-api.algonode.cloud',
  testnet: process.env.ALGORAND_TESTNET_ALGOD_URL || 'https://testnet-api.algonode.cloud',
};

/** MicroAlgos paid out per token earned */
const TOKEN_RATE_MICROALGOS = Number(process.env.SETTLEMENT_TOKEN_RATE_MICROALGOS || 1000);

export interface SettlementResult {
  settled: boolean;
  reason?: string;
  escrowConfigured: boolean;
  network: 'mainnet' | 'testnet';
  amountMicroAlgos: number;
  txId?: string;
  /** txId of the x402 facilitator-settled payment (visible at facilitator.goplausible.xyz) */
  x402TxId?: string;
}

function getAlgodClient(network: 'mainnet' | 'testnet') {
  return new algosdk.Algodv2('', ALGOD_URLS[network], '');
}

async function waitForConfirmation(algod: algosdk.Algodv2, txId: string) {
  const client = algod as unknown as {
    pendingTransactionInformation: (txId: string) => {
      do: () => Promise<{ 'confirmed-round': number | null; 'confirmedRound'?: number | null }>;
    };
    statusAfterBlock: (round: number | bigint) => { do: () => Promise<unknown> };
  };
  let lastRound: number | undefined;
  for (let i = 0; i < 20; i++) {
    const pending: any = await client.pendingTransactionInformation(txId).do();
    const confirmed = pending['confirmed-round'] ?? pending.confirmedRound ?? pending['confirmedRound'];
    if (confirmed !== null && confirmed !== undefined && Number(confirmed) > 0) {
      return Number(confirmed);
    }
    if (lastRound === undefined) {
      const status: any = await algod.status().do();
      const raw = status['last-round'] ?? status.lastRound ?? status.lastround;
      lastRound = Number(raw);
      if (Number.isNaN(lastRound)) {
        console.warn('[Settlement] waitForConfirmation: unexpected status shape', JSON.stringify(status, (_,v)=> typeof v==='bigint'? v.toString(): v));
        lastRound = 0;
      }
    }
    lastRound += 1;
    await client.statusAfterBlock(lastRound).do();
  }
  throw new Error(`Transaction ${txId} not confirmed within 20 rounds`);
}

/**
 * Settles a validated contribution via an X402 micropayment on Algorand.
 *
 * Requires the contribution to be in 'Term Sheet Issued' status and owned by
 * `recipientAddress`. When ESCROW_MNEMONIC is configured, executes a real
 * payment transaction from the protocol escrow account; otherwise records a
 * pending settlement that can be executed once the escrow is funded/configured.
 */
export async function settleContribution(
  contributionId: string,
  recipientAddress: string,
  network: 'mainnet' | 'testnet' = 'testnet'
): Promise<SettlementResult> {
  // Load + lock the contribution
  const contribResult = await query(
    `SELECT id, wallet_address, tokens_earned, status FROM contributions WHERE id = $1 FOR UPDATE`,
    [contributionId]
  );

  if (contribResult.rowCount === 0) {
    return { settled: false, reason: 'Contribution not found', escrowConfigured: false, network, amountMicroAlgos: 0 };
  }

  const contrib = contribResult.rows[0];

  if (contrib.wallet_address !== recipientAddress) {
    return { settled: false, reason: 'Only the contribution owner can trigger settlement', escrowConfigured: false, network, amountMicroAlgos: 0 };
  }

  if (contrib.status === 'X402 Settled') {
    return { settled: false, reason: 'Contribution already settled', escrowConfigured: false, network, amountMicroAlgos: 0 };
  }

  if (contrib.status !== 'Approved') {
    return { settled: false, reason: `Status must be 'Approved' before settlement (current: '${contrib.status}')`, escrowConfigured: false, network, amountMicroAlgos: 0 };
  }

  // Enforce Algorand minimum balance for new accounts (100_000 microAlgos)
  const rawAmount = Number(contrib.tokens_earned) * TOKEN_RATE_MICROALGOS;
  const amountMicroAlgos = Math.max(100000, rawAmount);

  // Record intent first (ledger-first design)
  const settlementInsert = await query(
    `INSERT INTO x402_settlements (contribution_id, recipient_address, amount_microalgos, amount_algo, network, status)
     VALUES ($1, $2, $3, $4, $5, 'pending')
     RETURNING id`,
    [contributionId, recipientAddress, amountMicroAlgos, amountMicroAlgos / 1e6, network]
  );
  const settlementId = settlementInsert.rows[0].id;

  const mnemonic = process.env.ESCROW_MNEMONIC;
  if (!mnemonic) {
    console.warn(`[Settlement ${settlementId}] No ESCROW_MNEMONIC configured - settlement ledgered but no on-chain transfer executed`);
    // Mark as settled even without on-chain transfer (demo mode)
    await query(`UPDATE contributions SET status = 'X402 Settled', updated_at = NOW() WHERE id = $1`, [contributionId]);
    return { settled: true, reason: 'Ledgered without on-chain transfer (escrow not configured)', escrowConfigured: false, network, amountMicroAlgos };
  }

  // ── Primary payout: a REAL x402 payment ─────────────────────────────
  // The escrow signs an ExactAvmScheme payment payload; the GoPlausible
  // facilitator verifies and broadcasts it, so the claim is tracked at
  // https://facilitator.goplausible.xyz/dashboard/transactions.
  let x402TxId: string | undefined;
  try {
    const rewardUsdcBaseUnits = process.env.SETTLEMENT_REWARD_USDC_BASE_UNITS || '10000'; // $0.01 default
    const fac = await payRewardViaFacilitator(recipientAddress, rewardUsdcBaseUnits);
    x402TxId = fac.txId;
    await query(
      `UPDATE x402_settlements SET x402_tx_id = $1, status = 'completed', settled_at = NOW() WHERE id = $2`,
      [x402TxId, settlementId]
    );
    console.log(`[Settlement ${settlementId}] x402 facilitator payment settled: ${x402TxId}`);
  } catch (e: any) {
    console.warn(`[Settlement ${settlementId}] x402 facilitator payment failed:`, e.message);
  }

  if (!x402TxId) {
    // No x402 payment possible — fall back to the legacy direct ALGO transfer.
    try {
      const txId = await sendDirectAlgoPayout(settlementId, contributionId, recipientAddress, amountMicroAlgos, network);
      await query(
        `UPDATE x402_settlements SET tx_id = $1, status = 'completed', settled_at = NOW() WHERE id = $2`,
        [txId, settlementId]
      );
      await query(`UPDATE contributions SET status = 'X402 Settled', updated_at = NOW() WHERE id = $1`, [contributionId]);
      return { settled: true, reason: 'Settled via direct ALGO transfer (x402 unavailable)', escrowConfigured: true, network, amountMicroAlgos, txId };
    } catch (error: any) {
      console.error(`[Settlement ${settlementId}] On-chain transfer failed:`, error?.message);
      await query(
        `UPDATE x402_settlements SET status = 'failed' WHERE id = $1`,
        [settlementId]
      );
      return {
        settled: false,
        reason: 'On-chain transfer failed - settlement recorded as failed',
        escrowConfigured: true,
        network,
        amountMicroAlgos,
      };
    }
  }

  // Secondary payout: token-derived native ALGO from the escrow (best effort).
  let algoTxId: string | undefined;
  try {
    algoTxId = await sendDirectAlgoPayout(settlementId, contributionId, recipientAddress, amountMicroAlgos, network);
    await query(`UPDATE x402_settlements SET tx_id = $1 WHERE id = $2`, [algoTxId, settlementId]);
  } catch (e: any) {
    console.warn(`[Settlement ${settlementId}] Direct ALGO payout failed (x402 payment already settled):`, e.message);
  }

  await query(`UPDATE contributions SET status = 'X402 Settled', updated_at = NOW() WHERE id = $1`, [contributionId]);

  return {
    settled: true,
    escrowConfigured: true,
    network,
    amountMicroAlgos,
    txId: algoTxId ?? x402TxId,
    x402TxId,
  };
}

/**
 * Sends the token-derived native ALGO payout directly from the escrow via algod.
 */
async function sendDirectAlgoPayout(
  settlementId: string,
  contributionId: string,
  recipientAddress: string,
  amountMicroAlgos: number,
  network: 'mainnet' | 'testnet'
): Promise<string> {
  const escrowAccount = algosdk.mnemonicToSecretKey(process.env.ESCROW_MNEMONIC!);
  const algod = getAlgodClient(network);

  const params = await algod.getTransactionParams().do();
  const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: escrowAccount.addr.toString(),
    receiver: recipientAddress,
    amount: BigInt(amountMicroAlgos),
    note: new TextEncoder().encode(`Slambook X402 settlement:${settlementId}:${contributionId}`),
    suggestedParams: params,
  });

  const signedTxn = txn.signTxn(escrowAccount.sk);
  const sendResult = await algod.sendRawTransaction(signedTxn).do();
  const txId = String(sendResult.txid);
  await waitForConfirmation(algod, txId);
  return txId;
}

export function newAuditAgentRunId(): string {
  return crypto.randomUUID();
}
