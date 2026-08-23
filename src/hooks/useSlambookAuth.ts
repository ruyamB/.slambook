import { useContext } from 'react';
import { WalletAuthContext } from '../context/walletContextDefinition';

export function useSlambookAuth() {
  return useContext(WalletAuthContext);
}
