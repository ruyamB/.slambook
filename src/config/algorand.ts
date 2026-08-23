export type AlgorandNetwork = 'mainnet' | 'testnet';

export interface AlgorandNetworkConfig {
  name: string;
  genesisId: string;
  genesisHash: string;
  algodUrl: string;
  algodPort: string | number;
  algodToken: string;
  indexerUrl: string;
  explorerUrl: string;
  isTestnet: boolean;
}

export const ALGORAND_NETWORKS: Record<AlgorandNetwork, AlgorandNetworkConfig> = {
  mainnet: {
    name: 'Algorand Mainnet',
    genesisId: 'mainnet-v1.0',
    genesisHash: 'wGHE2pwdvd7S12BL5Fa+qys34vhk6JwYzP7Wr9zkE4g=',
    algodUrl: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ALGORAND_NODE_URL) || 'https://mainnet-api.algonode.cloud',
    algodPort: 443,
    algodToken: '',
    indexerUrl: 'https://mainnet-idx.algonode.cloud',
    explorerUrl: 'https://allo.info',
    isTestnet: false,
  },
  testnet: {
    name: 'Algorand Testnet',
    genesisId: 'testnet-v1.0',
    genesisHash: 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOxo=',
    algodUrl: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ALGORAND_TESTNET_NODE_URL) || 'https://testnet-api.algonode.cloud',
    algodPort: 443,
    algodToken: '',
    indexerUrl: 'https://testnet-idx.algonode.cloud',
    explorerUrl: 'https://testnet.allo.info',
    isTestnet: true,
  },
};

export const DEFAULT_ALGORAND_NETWORK: AlgorandNetwork = 'mainnet';

export interface WalletInfo {
  id: 'pera' | 'defly' | 'lute' | 'injected';
  name: string;
  shortName: string;
  description: string;
  website: string;
  badge: string;
}

export const SUPPORTED_WALLETS: WalletInfo[] = [
  {
    id: 'pera',
    name: 'Pera Wallet',
    shortName: 'Pera',
    description: 'The standard Algorand mobile & web wallet with QR connect.',
    website: 'https://perawallet.app/',
    badge: 'Mobile & Web',
  },
  {
    id: 'defly',
    name: 'Defly Wallet',
    shortName: 'Defly',
    description: 'Algorand DeFi mobile wallet with high-speed signing.',
    website: 'https://defly.app/',
    badge: 'DeFi Mobile',
  },
  {
    id: 'lute',
    name: 'Lute Wallet',
    shortName: 'Lute',
    description: 'Sovereign web wallet with hardware & Ledger support.',
    website: 'https://lute.app/',
    badge: 'Web & Ledger',
  },
  {
    id: 'injected',
    name: 'Injected Provider',
    shortName: 'Extension',
    description: 'Browser extensions (Kibisis, AlgoSigner, Exodus).',
    website: 'https://algorand.co/ecosystem',
    badge: 'Browser Ext',
  },
];
