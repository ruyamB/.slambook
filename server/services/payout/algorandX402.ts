import algosdk from 'algosdk';
import { wrapFetchWithPayment, x402Client, decodePaymentResponseHeader } from '@x402/fetch';
import { ExactAvmScheme, toClientAvmSigner } from '@x402/avm';
import { ALGOD_URL, PAYOUT_NETWORK, USDC_ASA_ID, getTreasury, publicApiBaseUrl } from '../../config/chain.js';
import { REWARD_ROUTE_PREFIX } from '../../x402/rewardResource.js';
import type { PayoutProvider, PayoutRequest, PayoutReceipt } from './types.js';

/** An ASA transfer to a wallet that never opted into USDC fails the facilitator's simulation. */
export async function isOptedIntoUsdc(address: string): Promise<boolean> {
  const algod = new algosdk.Algodv2('', ALGOD_URL, '');
  const info = await algod.accountInformation(address).do();
  return (info.assets ?? []).some((a) => String(a.assetId) === USDC_ASA_ID);
}

/**
 * Pays a reward as a genuine x402 v2 client: GET the reward resource, receive
 * 402 + PAYMENT-REQUIRED, sign the USDC transfer with the treasury key, retry
 * with PAYMENT-SIGNATURE, and read the facilitator's settlement from PAYMENT-RESPONSE.
 */
export class AlgorandX402Payout implements PayoutProvider {
  readonly network = PAYOUT_NETWORK;

  async pay(req: PayoutRequest): Promise<PayoutReceipt> {
    const treasury = getTreasury();
    if (!treasury) throw new Error('TREASURY_MNEMONIC is not configured');

    if (!(await isOptedIntoUsdc(req.payTo))) {
      throw new Error('The contributor wallet has not opted into testnet USDC yet');
    }

    const client = x402Client.fromConfig({
      schemes: [{ network: PAYOUT_NETWORK, client: new ExactAvmScheme(toClientAvmSigner(treasury.privateKeyB64)) }],
      // The default $1 cap would block larger rewards; cap at exactly this payout instead.
      spendControls: {
        maxAmountPerPayment: false,
        allowedAssets: [{ network: PAYOUT_NETWORK, asset: USDC_ASA_ID, maxAmountPerPayment: req.amountBaseUnits }],
      },
      // Never sign anything other than the exact transfer this payout approved.
      policies: [
        (_version, reqs) =>
          reqs.filter(
            (r) =>
              r.network === PAYOUT_NETWORK &&
              r.scheme === 'exact' &&
              r.payTo === req.payTo &&
              String(r.asset) === USDC_ASA_ID &&
              r.amount === req.amountBaseUnits,
          ),
      ],
    });

    const fetchWithPayment = wrapFetchWithPayment(fetch, client);
    const url = `${publicApiBaseUrl()}${REWARD_ROUTE_PREFIX}/${encodeURIComponent(req.contributionId)}`;
    const res = await fetchWithPayment(url, { method: 'GET', headers: { Accept: 'application/json' } });

    const header = res.headers.get('PAYMENT-RESPONSE');
    if (!res.ok || !header) {
      const body = await res.text().catch(() => '');
      throw new Error(`x402 payout failed (HTTP ${res.status}): ${body.slice(0, 300)}`);
    }

    const settlement = decodePaymentResponseHeader(header);
    if (!settlement.success || !settlement.transaction) {
      throw new Error(`Facilitator did not settle: ${settlement.errorReason ?? 'unknown reason'}`);
    }

    return {
      txId: settlement.transaction,
      network: settlement.network,
      payer: settlement.payer ?? treasury.address,
      amountBaseUnits: settlement.amount ?? req.amountBaseUnits,
    };
  }
}
