import 'dotenv/config';
import algosdk from 'algosdk';
import { ALGORAND_TESTNET_CAIP2, USDC_TESTNET_ASA_ID } from '@x402/avm';

/**
 * Single source of truth for the chain Slambook pays out on.
 * Testnet only until the move to an EVM chain.
 */
export const PAYOUT_NETWORK = ALGORAND_TESTNET_CAIP2 as `${string}:${string}`;
export const USDC_ASA_ID = String(USDC_TESTNET_ASA_ID);
export const USDC_DECIMALS = 6;

export const FACILITATOR_URL = process.env.FACILITATOR_URL || 'https://facilitator.goplausible.xyz';
export const ALGOD_URL = process.env.ALGORAND_TESTNET_ALGOD_URL || 'https://testnet-api.algonode.cloud';

export interface ApiBaseUrl {
  url: string;
  source: 'PUBLIC_API_BASE_URL' | 'VERCEL_PROJECT_PRODUCTION_URL' | 'VERCEL_URL' | 'localhost';
  /** False when the URL is known not to work for the treasury's x402 call. */
  reachable: boolean;
  warning?: string;
}

/**
 * Where the treasury's x402 client reaches this server's reward resource.
 *
 * Never the auto-generated deployment URL in production: Vercel's Deployment
 * Protection puts VERCEL_URL behind a login, so the 402 handshake would get an
 * auth page. Order: PUBLIC_API_BASE_URL → (production) the project's production
 * domain → (preview) VERCEL_URL with a warning → localhost for local runs.
 */
export function resolveApiBaseUrl(env: NodeJS.ProcessEnv = process.env): ApiBaseUrl {
  if (env.PUBLIC_API_BASE_URL) return { url: env.PUBLIC_API_BASE_URL.replace(/\/$/, ''), source: 'PUBLIC_API_BASE_URL', reachable: true };
  if (env.VERCEL) {
    if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) {
      return { url: `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`, source: 'VERCEL_PROJECT_PRODUCTION_URL', reachable: true };
    }
    if (env.VERCEL_URL) {
      return {
        url: `https://${env.VERCEL_URL}`,
        source: 'VERCEL_URL',
        reachable: env.VERCEL_ENV !== 'production',
        warning: 'Payouts call the deployment URL, which Deployment Protection may hide behind a login. Set PUBLIC_API_BASE_URL.',
      };
    }
    return { url: '', source: 'localhost', reachable: false, warning: 'On Vercel without a public URL: set PUBLIC_API_BASE_URL.' };
  }
  return { url: `http://localhost:${env.PORT || 3001}`, source: 'localhost', reachable: env.NODE_ENV !== 'production',
    warning: env.NODE_ENV === 'production' ? 'Production without PUBLIC_API_BASE_URL: payouts would call localhost.' : undefined };
}

/** Base URL the treasury uses to reach this server's x402 reward resource. */
export function publicApiBaseUrl(): string {
  const r = resolveApiBaseUrl();
  if (!r.reachable) throw new Error(`Payout base URL not usable: ${r.warning ?? r.url}`);
  return r.url;
}

export interface TreasuryAccount {
  address: string;
  /** Base64 64-byte Ed25519 secret key, the format @x402/avm signers expect. */
  privateKeyB64: string;
}

let cachedTreasury: TreasuryAccount | null | undefined;

/** Loads the treasury (payer) account from TREASURY_MNEMONIC. Returns null when unset. */
export function getTreasury(): TreasuryAccount | null {
  if (cachedTreasury !== undefined) return cachedTreasury;
  const mnemonic = process.env.TREASURY_MNEMONIC?.trim();
  if (!mnemonic) {
    cachedTreasury = null;
    return null;
  }
  const account = algosdk.mnemonicToSecretKey(mnemonic);
  cachedTreasury = {
    address: account.addr.toString(),
    privateKeyB64: Buffer.from(account.sk).toString('base64'),
  };
  return cachedTreasury;
}
