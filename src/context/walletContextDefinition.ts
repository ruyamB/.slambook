import { createContext } from 'react';
import type { WalletAuthContextType } from '../types/slambook';

export const WalletAuthContext = createContext<WalletAuthContextType>({
  ready: false,
  authenticated: false,
  walletAddress: null,
  walletType: null,
  balance: null,
  network: 'mainnet',
  networkName: 'Algorand Mainnet',
  isConnecting: false,
  activeWalletId: null,
  connectWallet: async () => { },
  disconnect: async () => { },
  switchNetwork: () => { },
  signAuthMessage: async () => null,
  contributions: [],
  addContribution: async () => false,
  submitWithImage: async () => ({ ok: false }),
  retryContribution: async () => false,
  advanceContribution: async () => false,
  enableUsdcRewards: async () => false,
  authError: null,
  clearError: () => { },
  refreshBalance: async () => { },
});
