import { createContext } from 'react';
import type { WalletAuthContextType } from '../types/slambook';

export const WalletAuthContext = createContext<WalletAuthContextType>({
  ready: false,
  walletAddress: null,
  activeWalletId: null,
  isConnecting: false,
  algoBalance: null,
  usdcBaseUnits: null,
  usdcOptedIn: null,
  connectWallet: async () => false,
  disconnect: async () => {},
  enableUsdc: async () => false,
  contributions: [],
  refreshContributions: async () => {},
  uploadPage: async () => null,
  fetchImage: async () => null,
  authError: null,
  clearError: () => {},
});
