import type { Express, Request, Response } from 'express';
import { paymentMiddlewareFromHTTPServer, x402HTTPResourceServer, x402ResourceServer } from '@x402/express';
import { HTTPFacilitatorClient } from '@x402/core/server';
import type { FacilitatorClient } from '@x402/core/server';
import { ExactAvmScheme } from '@x402/avm/exact/server';
import { getSenderFromTransaction } from '@x402/avm';
import { FACILITATOR_URL, PAYOUT_NETWORK, USDC_ASA_ID, USDC_DECIMALS } from '../config/chain.js';

/**
 * The x402 reward resource.
 *
 * x402 is "client pays a server for a resource". A Slambook payout is a real
 * x402 exchange in which the treasury is the client and the resource's `payTo`
 * is the contributor's wallet:
 *
 *   treasury ── GET /api/x402/rewards/:id ─────────────▶ 402 + PAYMENT-REQUIRED
 *   treasury ── GET … + PAYMENT-SIGNATURE (signed ASA) ─▶ facilitator /verify
 *                                                        handler runs
 *                                                        facilitator /settle (USDC on-chain → contributor)
 *   treasury ◀── 200 + PAYMENT-RESPONSE (tx id) ─────────
 *
 * The amount and recipient are resolved from the database on every request, and
 * only the treasury may pay, so the route cannot be used to move funds anywhere else.
 */

export const REWARD_ROUTE_PREFIX = '/api/x402/rewards';

export interface PayableReward {
  contributionId: string;
  payTo: string;
  amountBaseUnits: string;
}

export interface SettledReward {
  contributionId: string;
  txId: string;
  payer: string;
  payTo: string;
  amountBaseUnits: string;
  network: string;
}

export interface RewardResourceDeps {
  /** Returns the reward only while the contribution is locked in the `Paying` state. */
  findPayable: (contributionId: string) => Promise<PayableReward | null>;
  /** Called after the facilitator has settled the transfer on-chain. Must be idempotent. */
  onSettled: (settled: SettledReward) => Promise<void>;
  /** Only payment payloads signed by this address are accepted. */
  treasuryAddress: string;
  facilitator?: FacilitatorClient;
}

export function contributionIdFromPath(path: string): string | null {
  const match = path.match(/\/api\/x402\/rewards\/([A-Za-z0-9-]{1,32})\/?$/);
  return match ? match[1] : null;
}

function payerOf(payload: unknown): string | null {
  try {
    const p = payload as { paymentGroup?: string[]; paymentIndex?: number };
    if (!Array.isArray(p.paymentGroup) || typeof p.paymentIndex !== 'number') return null;
    const encoded = p.paymentGroup[p.paymentIndex];
    if (!encoded) return null;
    return getSenderFromTransaction(Uint8Array.from(Buffer.from(encoded, 'base64')), true);
  } catch {
    return null;
  }
}

export function mountRewardResource(app: Express, deps: RewardResourceDeps) {
  const facilitator = deps.facilitator ?? new HTTPFacilitatorClient({ url: FACILITATOR_URL });
  const resourceServer = new x402ResourceServer(facilitator).register(PAYOUT_NETWORK, new ExactAvmScheme());

  // A payout takes two requests (402, then paid). Cache the lookup briefly so
  // payTo and price resolve from the same row within one exchange.
  const cache = new Map<string, { value: PayableReward | null; at: number }>();
  const lookup = async (id: string | null) => {
    if (!id) return null;
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < 2_000) return hit.value;
    const value = await deps.findPayable(id);
    cache.set(id, { value, at: Date.now() });
    return value;
  };
  const mustLookup = async (path: string) => {
    const reward = await lookup(contributionIdFromPath(path));
    if (!reward) throw new Error('Reward is not payable');
    return reward;
  };

  resourceServer.onBeforeVerify(async ({ paymentPayload, requirements, transportContext }) => {
    const path = (transportContext as { request?: { path?: string } } | undefined)?.request?.path ?? '';
    const reward = await lookup(contributionIdFromPath(path));
    if (!reward) return { abort: true, reason: 'reward_not_payable' };

    const payer = payerOf(paymentPayload.payload);
    if (payer !== deps.treasuryAddress) {
      return { abort: true, reason: 'payer_not_treasury', message: 'Only the Slambook treasury can pay rewards' };
    }
    if (requirements.payTo !== reward.payTo || requirements.amount !== reward.amountBaseUnits || String(requirements.asset) !== USDC_ASA_ID) {
      return { abort: true, reason: 'requirements_mismatch' };
    }
  });

  resourceServer.onAfterSettle(async ({ result, requirements, transportContext }) => {
    if (!result.success) return;
    const path = (transportContext as { request?: { path?: string } } | undefined)?.request?.path ?? '';
    const contributionId = contributionIdFromPath(path);
    if (!contributionId) return;
    cache.delete(contributionId);
    await deps.onSettled({
      contributionId,
      txId: result.transaction,
      payer: result.payer ?? deps.treasuryAddress,
      payTo: requirements.payTo,
      amountBaseUnits: result.amount ?? requirements.amount,
      network: result.network,
    });
  });

  const httpServer = new x402HTTPResourceServer(resourceServer, {
    [`GET ${REWARD_ROUTE_PREFIX}/:id`]: {
      accepts: {
        scheme: 'exact',
        network: PAYOUT_NETWORK,
        payTo: async (ctx) => (await mustLookup(ctx.path)).payTo,
        price: async (ctx) => ({
          asset: USDC_ASA_ID,
          amount: (await mustLookup(ctx.path)).amountBaseUnits,
          extra: { name: 'USDC', decimals: USDC_DECIMALS },
        }),
        maxTimeoutSeconds: 120,
      },
      description: 'Slambook contributor reward',
      mimeType: 'application/json',
    },
  }).onProtectedRequest(async (ctx) => {
    const reward = await lookup(contributionIdFromPath(ctx.path));
    if (!reward) return { abort: true, reason: 'This reward is not awaiting payout' };
  });

  app.use(paymentMiddlewareFromHTTPServer(httpServer));

  // Reached only with a verified payment; the middleware settles after this responds.
  app.get(`${REWARD_ROUTE_PREFIX}/:id`, (req: Request, res: Response) => {
    res.json({ ok: true, contributionId: req.params.id });
  });
}
