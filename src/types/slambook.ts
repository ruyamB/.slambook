export type AlgorandWalletType = 'pera' | 'defly' | 'lute' | 'injected';
export type AlgorandNetworkType = 'mainnet' | 'testnet';

export interface SlambookContribution {
  id: string;
  title: string;
  author: string;
  type: 'pages' | 'marginalia' | 'memory';
  annotation: string;
  rarityScore: number;
  status: 'Pending' | 'Validated' | 'Term Sheet Issued' | 'Approved' | 'X402 Settled';
  tokensEarned: number;
  submittedAt: string;
  /** True when the backend write failed and only the local copy exists */
  pendingSync?: boolean;
  settlementTxId?: string;
  /** txId of the x402 facilitator-settled USDC payment (visible at facilitator.goplausible.xyz) */
  settlementX402TxId?: string;
  settlementAmountAlgo?: string;
}

export interface WalletAuthContextType {
  ready: boolean;
  authenticated: boolean;
  walletAddress: string | null;
  walletType: AlgorandWalletType | null;
  balance: string | null;
  network: AlgorandNetworkType;
  networkName: string;
  isConnecting: boolean;
  activeWalletId: AlgorandWalletType | null;
  connectWallet: (walletType?: AlgorandWalletType) => Promise<void>;
  disconnect: () => Promise<void>;
  switchNetwork: (network: AlgorandNetworkType) => void;
  signAuthMessage: () => Promise<{ address: string; message: string; signature: string } | null>;
  contributions: SlambookContribution[];
  addContribution: (c: Omit<SlambookContribution, 'id' | 'submittedAt'>) => Promise<boolean>;
  submitWithImage: (data: { title: string; author: string; type: 'pages' | 'marginalia' | 'memory'; imageFile: File }) => Promise<{ ok: boolean; scoring?: any; ocr?: any }>;
  retryContribution: (id: string) => Promise<boolean>;
  advanceContribution: (id: string, action: 'settle') => Promise<boolean>;
  /** Signs + broadcasts a USDC opt-in with the connected wallet so x402 rewards can settle. Resolves false on failure. */
  enableUsdcRewards: () => Promise<boolean>;
  authError: string | null;
  clearError: () => void;
  refreshBalance: () => Promise<void>;
}
