/** Slambook pays out on Algorand testnet until the move to an EVM chain. */
export const ALGORAND = {
  name: 'Algorand Testnet',
  genesisId: 'testnet-v1.0',
  genesisHash: 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=',
  algodUrl: import.meta.env?.VITE_ALGORAND_TESTNET_NODE_URL || 'https://testnet-api.algonode.cloud',
  algodPort: 443,
  algodToken: '',
  explorerTxUrl: (txId: string) => `https://lora.algokit.io/testnet/transaction/${txId}`,
  explorerAccountUrl: (address: string) => `https://lora.algokit.io/testnet/account/${address}`,
} as const;

export const USDC_ASA_ID = 10458941;
export const USDC_DECIMALS = 6;

export interface WalletInfo {
  id: 'pera' | 'defly' | 'lute' | 'injected';
  name: string;
  hint: string;
}

export const SUPPORTED_WALLETS: WalletInfo[] = [
  { id: 'pera', name: 'Pera', hint: 'Phone or web' },
  { id: 'defly', name: 'Defly', hint: 'Phone' },
  { id: 'lute', name: 'Lute', hint: 'Web & Ledger' },
  { id: 'injected', name: 'Extension', hint: 'Kibisis, AlgoSigner' },
];

export function formatUsdc(baseUnits: string | number | null | undefined): string {
  const n = Number(baseUnits ?? 0) / 10 ** USDC_DECIMALS;
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
