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

/** Base URL the treasury uses to reach this server's x402 reward resource. */
export function publicApiBaseUrl(): string {
  if (process.env.PUBLIC_API_BASE_URL) return process.env.PUBLIC_API_BASE_URL.replace(/\/$/, '');
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${process.env.PORT || 3001}`;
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
