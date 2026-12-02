/**
 * Real testnet cash-out through the full x402 flow, without the database.
 *
 *   npx tsx scripts/test-payout.ts status
 *   npx tsx scripts/test-payout.ts optin                  # treasury opts into USDC (needs ~0.2 ALGO)
 *   npx tsx scripts/test-payout.ts pay <address> <usdc>   # e.g. pay KGS5... 0.10
 *
 * `pay` mounts the real reward resource on a local port with one in-memory
 * reward, then the treasury pays it as an x402 client (402 → PAYMENT-SIGNATURE →
 * facilitator verify/settle → PAYMENT-RESPONSE). Uses TREASURY_MNEMONIC from .env.
 */
import 'dotenv/config';
import algosdk from 'algosdk';
import express from 'express';

const PORT = 3998;
process.env.PUBLIC_API_BASE_URL = `http://localhost:${PORT}`;

const { getTreasury, ALGOD_URL, USDC_ASA_ID } = await import('../server/config/chain');
const algod = new algosdk.Algodv2('', ALGOD_URL, '');
const treasury = getTreasury();
if (!treasury) throw new Error('TREASURY_MNEMONIC is not set in .env');

async function balances(address: string) {
  try {
    const info = await algod.accountInformation(address).do();
    const usdc = (info.assets ?? []).find((a) => String(a.assetId) === USDC_ASA_ID);
    return { algo: Number(info.amount) / 1e6, usdcOptedIn: Boolean(usdc), usdc: usdc ? Number(usdc.amount) / 1e6 : 0 };
  } catch {
    return { algo: 0, usdcOptedIn: false, usdc: 0 };
  }
}

const [cmd, to, amount] = process.argv.slice(2);

if (cmd === 'status') {
  console.log('treasury', treasury.address, await balances(treasury.address));
  if (to) console.log('recipient', to, await balances(to));
} else if (cmd === 'optin') {
  const sk = algosdk.mnemonicToSecretKey(process.env.TREASURY_MNEMONIC!.trim()).sk;
  const params = await algod.getTransactionParams().do();
  const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
    sender: treasury.address, receiver: treasury.address, assetIndex: BigInt(USDC_ASA_ID), amount: 0n, suggestedParams: params,
  });
  const { txid } = await algod.sendRawTransaction(txn.signTxn(sk)).do();
  await algosdk.waitForConfirmation(algod, txid, 8);
  console.log('treasury opted into USDC:', txid);
} else if (cmd === 'send-algo') {
  // Plain testnet ALGO top-up from the treasury (not an x402 payment).
  if (!to || !algosdk.isValidAddress(to) || !amount) throw new Error('usage: send-algo <address> <algo>');
  const sk = algosdk.mnemonicToSecretKey(process.env.TREASURY_MNEMONIC!.trim()).sk;
  const params = await algod.getTransactionParams().do();
  const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: treasury.address, receiver: to, amount: BigInt(Math.round(Number(amount) * 1e6)),
    note: new TextEncoder().encode('Slambook treasury test transfer'), suggestedParams: params,
  });
  const { txid } = await algod.sendRawTransaction(txn.signTxn(sk)).do();
  await algosdk.waitForConfirmation(algod, txid, 8);
  console.log('sent', amount, 'ALGO:', txid);
} else if (cmd === 'pay') {
  if (!to || !algosdk.isValidAddress(to) || !amount) throw new Error('usage: pay <address> <usdc>');
  const baseUnits = String(Math.round(Number(amount) * 1e6));
  const { mountRewardResource } = await import('../server/x402/rewardResource');
  const { AlgorandX402Payout } = await import('../server/services/payout/algorandX402');
  const id = `SB-CASHOUT-${Date.now().toString(36).toUpperCase()}`;
  let open = true;
  const app = express();
  mountRewardResource(app, {
    treasuryAddress: treasury.address,
    findPayable: async (cid) => (cid === id && open ? { contributionId: id, payTo: to, amountBaseUnits: baseUnits } : null),
    onSettled: async (s) => { open = false; console.log('[server] afterSettle', s.txId); },
  });
  const server = app.listen(PORT);
  await new Promise((r) => setTimeout(r, 2000));
  try {
    // Wall clock from the first request (which gets the 402) to the decoded PAYMENT-RESPONSE.
    const started = performance.now();
    const receipt = await new AlgorandX402Payout().pay({ contributionId: id, payTo: to, amountBaseUnits: baseUnits });
    const seconds = (performance.now() - started) / 1000;
    console.log('\nPAID via x402', receipt);
    console.log(`settled in ${seconds.toFixed(2)}s (402 -> PAYMENT-SIGNATURE -> facilitator settle -> PAYMENT-RESPONSE)`);
    console.log(`https://lora.algokit.io/testnet/transaction/${receipt.txId}`);
  } finally {
    server.close();
  }
} else {
  console.log('commands: status [address] | optin | pay <address> <usdc>');
}
process.exit(0);
