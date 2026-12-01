/**
 * Live x402 smoke test of the reward flow, without a database or real funds.
 *
 * Mounts the real reward resource on a throwaway port with a stubbed DB row and
 * pays it with the real treasury client using a fresh, UNFUNDED testnet key.
 * Expected: a genuine 402 → PAYMENT-SIGNATURE → facilitator /verify round trip
 * that the facilitator rejects because the payer has no USDC. Nothing moves.
 *
 *   npx tsx scripts/x402-smoke.ts [payToAddress]
 */
import algosdk from 'algosdk';
import express from 'express';
import { wrapFetchWithPayment, x402Client, decodePaymentResponseHeader } from '@x402/fetch';
import { ExactAvmScheme, toClientAvmSigner } from '@x402/avm';
import { decodePaymentRequiredHeader } from '@x402/core/http';

const PORT = 3999;
const payer = algosdk.generateAccount();
const payTo = process.argv[2] || algosdk.generateAccount().addr.toString();
process.env.PUBLIC_API_BASE_URL = `http://localhost:${PORT}`;

const { mountRewardResource, REWARD_ROUTE_PREFIX } = await import('../server/x402/rewardResource');
const { PAYOUT_NETWORK, USDC_ASA_ID } = await import('../server/config/chain');

const app = express();
mountRewardResource(app, {
  // SMOKE_WRONG_TREASURY=1 checks that a non-treasury payer is refused before /verify.
  treasuryAddress: process.env.SMOKE_WRONG_TREASURY ? algosdk.generateAccount().addr.toString() : payer.addr.toString(),
  findPayable: async (id) => (id === 'SB-SMOKE' ? { contributionId: id, payTo, amountBaseUnits: '750000' } : null),
  onSettled: async (s) => console.log('onSettled', s),
});
const server = app.listen(PORT);
await new Promise((r) => setTimeout(r, 1500)); // let the middleware sync with the facilitator

const url = `http://localhost:${PORT}${REWARD_ROUTE_PREFIX}/SB-SMOKE`;

// 1. Unpaid request → real 402
const unpaid = await fetch(url);
const required = unpaid.headers.get('PAYMENT-REQUIRED');
console.log('\n1) unpaid status:', unpaid.status);
console.log('   PAYMENT-REQUIRED:', JSON.stringify(required ? decodePaymentRequiredHeader(required) : null, null, 2));

// 2. Unknown contribution → refused before any payment terms are offered
const unknown = await fetch(`http://localhost:${PORT}${REWARD_ROUTE_PREFIX}/SB-NOPE`);
console.log('\n2) not-payable status:', unknown.status, await unknown.text());

// 3. Treasury client pays (unfunded key → facilitator must reject)
const client = x402Client.fromConfig({
  schemes: [{ network: PAYOUT_NETWORK, client: new ExactAvmScheme(toClientAvmSigner(Buffer.from(payer.sk).toString('base64'))) }],
  spendControls: { maxAmountPerPayment: false, allowedAssets: [{ network: PAYOUT_NETWORK, asset: USDC_ASA_ID, maxAmountPerPayment: '750000' }] },
});
const sent: string[] = [];
const spyFetch: typeof fetch = async (input, init) => {
  const h = new Headers((init as RequestInit | undefined)?.headers ?? (input instanceof Request ? input.headers : undefined));
  if (h.get('PAYMENT-SIGNATURE')) sent.push(h.get('PAYMENT-SIGNATURE')!);
  return fetch(input, init);
};
try {
  const paid = await wrapFetchWithPayment(spyFetch, client)(url);
  const resp = paid.headers.get('PAYMENT-RESPONSE');
  const rejected = paid.headers.get('PAYMENT-REQUIRED');
  console.log('\n3) paid status:', paid.status, resp ? decodePaymentResponseHeader(resp) : rejected ? decodePaymentRequiredHeader(rejected).error : await paid.text());
} catch (e) {
  console.log('\n3) client error:', (e as Error).message);
}
if (sent[0]) {
  const decoded = JSON.parse(Buffer.from(sent[0], 'base64').toString());
  console.log('   PAYMENT-SIGNATURE sent: x402Version', decoded.x402Version, 'scheme', decoded.accepted?.scheme,
    'payTo', decoded.accepted?.payTo, 'amount', decoded.accepted?.amount, 'group size', decoded.payload?.paymentGroup?.length);
}
server.close();
process.exit(0);
