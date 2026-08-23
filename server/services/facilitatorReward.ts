import algosdk from 'algosdk';
import { toClientAvmSigner } from '@x402/avm';
import { ExactAvmScheme } from '@x402/avm/exact/client';

const ALGORAND_TESTNET = 'algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=';
const FACILITATOR_URL = process.env.FACILITATOR_URL || 'https://facilitator.goplausible.xyz';
const USDC_TESTNET_ASA_ID = '10458941';

/**
 * The facilitator simulates the transfer in /verify; an ASA transfer to a
 * wallet that never opted into USDC always fails simulation.
 */
async function assertRecipientOptedIn(contributorAddress: string): Promise<void> {
  const algodUrl = process.env.ALGORAND_TESTNET_ALGOD_URL || 'https://testnet-api.algonode.cloud';
  const algod = new algosdk.Algodv2('', algodUrl, '');
  const info: any = await algod.accountInformation(contributorAddress).do();
  const assets: Array<Record<string, any>> = info.assets || [];
  const optedIn = assets.some((a) => {
    const id = a.assetId ?? a['asset-id'];
    return id !== undefined && String(id) === USDC_TESTNET_ASA_ID;
  });
  if (!optedIn) {
    throw new Error(
      `Contributor ${contributorAddress} has not opted into USDC (asset ${USDC_TESTNET_ASA_ID}) on testnet - connect the wallet once via Slambook to auto-opt-in; facilitator reward cannot settle until then`
    );
  }
}

/**
 * Pays a contributor USDC via the GoPlausible x402 facilitator so the tx appears
 * in https://facilitator.goplausible.xyz/dashboard/transactions.
 * Uses the escrow's private key as the payer.
 */
export async function payRewardViaFacilitator(
  contributorAddress: string,
  amountBaseUnits: string = '10000', // $0.01 USDC (10458941, 6 decimals)
): Promise<{ txId: string; amount: string }> {
  const mnemonic = process.env.ESCROW_MNEMONIC;
  if (!mnemonic) throw new Error('ESCROW_MNEMONIC not configured');
  const escrow = algosdk.mnemonicToSecretKey(mnemonic);
  const payerKeyB64 = Buffer.from(escrow.sk).toString('base64');

  await assertRecipientOptedIn(contributorAddress);

  // Build a paymentRequirements with payTo = contributor and call the
  // facilitator's /verify + /settle so the transfer is tracked in its dashboard.
  const paymentRequirements = {
    scheme: 'exact' as const,
    network: ALGORAND_TESTNET,
    amount: amountBaseUnits,
    asset: USDC_TESTNET_ASA_ID,
    payTo: contributorAddress,
    maxTimeoutSeconds: 300,
    extra: { name: 'USDC', decimals: 6 },
  };

  const { HTTPFacilitatorClient } = await import('@x402/core/server');
  const facilitator = new (HTTPFacilitatorClient as any)({ url: FACILITATOR_URL });

  // Create the payment payload via the scheme
  const scheme: any = new (ExactAvmScheme as any)(toClientAvmSigner(payerKeyB64));
  const { payload } = await scheme.createPaymentPayload(2, paymentRequirements);

  const paymentPayload = {
    x402Version: 2,
    payload,
  };

  // Verify with facilitator
  const verifyRes: any = await facilitator.verify(paymentPayload, paymentRequirements);
  if (!verifyRes?.isValid) {
    throw new Error(`Facilitator verify failed: ${JSON.stringify(verifyRes)}`);
  }

  // Settle — this broadcasts the USDC transfer and logs it in the dashboard
  const settleRes: any = await facilitator.settle(paymentPayload, paymentRequirements);
  const txId = settleRes?.transaction ?? settleRes?.txId ?? settleRes?.txHash;
  if (!txId) throw new Error(`Facilitator settle returned no txId: ${JSON.stringify(settleRes)}`);

  return { txId, amount: amountBaseUnits };
}
