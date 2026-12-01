import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import type { ReactNode } from 'react';
import algosdk from 'algosdk';
import { PeraWalletConnect } from '@perawallet/connect';
import { DeflyWalletConnect } from '@blockshake/defly-connect';
import LuteConnect from 'lute-connect';
import { ALGORAND, USDC_ASA_ID } from '../config/algorand';
import type {
  AlgorandWalletType,
  SlambookContribution,
  UploadInput,
  WalletAuthContextType,
} from '../types/slambook';
import { WalletAuthContext } from './walletContextDefinition';
import { compressImage } from '../lib/compressImage';

const SESSION_KEY = 'slambook_session';
const POLL_MS = 6000;

function isUserCancel(message: string) {
  return /reject|cancel|closed/i.test(message);
}

function toB64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function WalletAuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [activeWalletId, setActiveWalletId] = useState<AlgorandWalletType | null>(null);
  const [algoBalance, setAlgoBalance] = useState<string | null>(null);
  const [usdcBaseUnits, setUsdcBaseUnits] = useState<string | null>(null);
  const [usdcOptedIn, setUsdcOptedIn] = useState<boolean | null>(null);
  const [contributions, setContributions] = useState<SlambookContribution[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);

  const peraRef = useRef<PeraWalletConnect | null>(null);
  const deflyRef = useRef<DeflyWalletConnect | null>(null);
  const luteRef = useRef<LuteConnect | null>(null);

  const getPera = useCallback(() => (peraRef.current ??= new PeraWalletConnect({ shouldShowSignTxnToast: true })), []);
  const getDefly = useCallback(() => (deflyRef.current ??= new DeflyWalletConnect({ shouldShowSignTxnToast: true })), []);
  const getLute = useCallback(() => (luteRef.current ??= new LuteConnect('Slambook')), []);

  const algod = useMemo(() => new algosdk.Algodv2(ALGORAND.algodToken, ALGORAND.algodUrl, ALGORAND.algodPort), []);

  // ── Balances ────────────────────────────────────────────────────
  const readAccount = useCallback(async (address: string) => {
    try {
      const info = await algod.accountInformation(address).do();
      setAlgoBalance((Number(info.amount) / 1e6).toFixed(2));
      const usdc = (info.assets ?? []).find((a) => Number(a.assetId) === USDC_ASA_ID);
      setUsdcOptedIn(Boolean(usdc));
      setUsdcBaseUnits(usdc ? String(usdc.amount) : '0');
    } catch {
      // A brand-new, unfunded account is "not found" on algod.
      setAlgoBalance('0.00');
      setUsdcOptedIn(false);
      setUsdcBaseUnits('0');
    }
  }, [algod]);

  // ── Signing helpers ─────────────────────────────────────────────
  const signTxn = useCallback(async (txn: algosdk.Transaction, address: string): Promise<Uint8Array | null> => {
    if (activeWalletId === 'pera' && peraRef.current) {
      return (await peraRef.current.signTransaction([[{ txn }]], address))?.[0] ?? null;
    }
    if (activeWalletId === 'defly' && deflyRef.current) {
      return (await deflyRef.current.signTransaction([[{ txn }]], address))?.[0] ?? null;
    }
    const txnB64 = toB64(txn.toByte());
    if (activeWalletId === 'lute' && luteRef.current) {
      return (await luteRef.current.signTxns([{ txn: txnB64 }]))?.[0] ?? null;
    }
    if (activeWalletId === 'injected') {
      const w = window as unknown as { algorand?: { signTxns?: (t: unknown[]) => Promise<unknown[]> } };
      const res = await w.algorand?.signTxns?.([{ txn: txnB64 }]);
      const first = res?.[0] as string | { signedTxn?: string } | undefined;
      const b64 = typeof first === 'string' ? first : first?.signedTxn;
      return b64 ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : null;
    }
    return null;
  }, [activeWalletId]);

  const signBytes = useCallback(async (bytes: Uint8Array, address: string): Promise<string> => {
    const wallet = activeWalletId === 'pera' ? peraRef.current : activeWalletId === 'defly' ? deflyRef.current : null;
    const signer = wallet as unknown as { signData?: (d: unknown[], a: string) => Promise<Uint8Array[]> } | null;
    if (!signer?.signData) throw new Error('Sign-in needs Pera or Defly (they can sign messages).');
    const signed = await signer.signData([{ data: bytes, message: 'Sign in to Slambook' }], address);
    if (!signed?.[0]) throw new Error('The wallet returned no signature.');
    return toB64(signed[0]);
  }, [activeWalletId]);

  // ── Session: one signature, then a 12h token ────────────────────
  const getSession = useCallback(async (): Promise<string | null> => {
    if (!walletAddress) return null;
    try {
      const cached = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
      if (cached?.address === walletAddress && cached.expiresAt > Date.now() + 60_000) return cached.token;
    } catch {
      // ignore
    }
    try {
      const ch = await fetch('/api/users/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, network: 'testnet' }),
      }).then((r) => r.json());
      if (!ch?.message) throw new Error(ch?.error || 'Could not start sign-in.');
      const signature = await signBytes(new TextEncoder().encode(ch.message), walletAddress);
      const proof = btoa(JSON.stringify({ address: walletAddress, message: ch.message, signature }));
      const res = await fetch('/api/users/session', { method: 'POST', headers: { Authorization: `Bearer ${proof}` } });
      const data = await res.json();
      if (!res.ok || !data?.token) throw new Error(data?.error || 'Sign-in failed.');
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ address: walletAddress, token: data.token, expiresAt: data.expiresAt }));
      return data.token as string;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setAuthError(isUserCancel(message) ? 'Sign-in was cancelled.' : message);
      return null;
    }
  }, [walletAddress, signBytes]);

  // ── USDC opt-in (needed once before a wallet can receive rewards) ─
  const enableUsdc = useCallback(async (): Promise<boolean> => {
    if (!walletAddress) return false;
    try {
      const params = await algod.getTransactionParams().do();
      const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
        sender: walletAddress,
        receiver: walletAddress,
        assetIndex: BigInt(USDC_ASA_ID),
        amount: BigInt(0),
        note: new TextEncoder().encode('Slambook: receive USDC rewards'),
        suggestedParams: params,
      });
      const signed = await signTxn(txn, walletAddress);
      if (!signed) throw new Error('The wallet did not sign the opt-in.');
      const { txid } = await algod.sendRawTransaction(signed).do();
      await algosdk.waitForConfirmation(algod, txid, 8);
      await readAccount(walletAddress);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/overspend|below min/i.test(message)) {
        setAuthError('Your wallet needs a little testnet ALGO first (about 0.2).');
      } else if (!isUserCancel(message)) {
        setAuthError(`Could not enable USDC: ${message}`);
      }
      return false;
    }
  }, [walletAddress, algod, signTxn, readAccount]);

  // ── Contributions ───────────────────────────────────────────────
  const refreshContributions = useCallback(async () => {
    if (!walletAddress) return;
    try {
      const data = await fetch(`/api/contributions?wallet=${encodeURIComponent(walletAddress)}`).then((r) => r.json());
      if (data?.success && Array.isArray(data.contributions)) setContributions(data.contributions);
    } catch {
      // keep what we have; the next poll retries
    }
  }, [walletAddress]);

  useEffect(() => {
    if (!walletAddress) {
      setContributions([]);
      return;
    }
    void refreshContributions();
  }, [walletAddress, refreshContributions]);

  // Poll while anything is moving, so status changes appear on their own.
  const hasMoving = contributions.some((c) => ['Scoring', 'In Review', 'Approved', 'Paying'].includes(c.status));
  const lastPaidCount = useRef(0);
  useEffect(() => {
    if (!walletAddress || !hasMoving) return;
    const t = setInterval(() => void refreshContributions(), POLL_MS);
    return () => clearInterval(t);
  }, [walletAddress, hasMoving, refreshContributions]);
  useEffect(() => {
    const paid = contributions.filter((c) => c.status === 'Paid').length;
    if (walletAddress && paid !== lastPaidCount.current) void readAccount(walletAddress);
    lastPaidCount.current = paid;
  }, [contributions, walletAddress, readAccount]);

  const uploadPage = useCallback(async ({ type, file, title, author }: UploadInput): Promise<SlambookContribution | null> => {
    setAuthError(null);
    const token = await getSession();
    if (!token) return null;
    try {
      const image = await compressImage(file);
      const form = new FormData();
      form.append('type', type);
      if (title) form.append('title', title);
      if (author) form.append('author', author);
      form.append('image', image, image.name);
      const res = await fetch('/api/contributions', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) sessionStorage.removeItem(SESSION_KEY);
      if (!res.ok || !data?.contribution) throw new Error(data?.error || 'Upload failed.');
      setContributions((prev) => [data.contribution, ...prev.filter((c) => c.id !== data.contribution.id)]);
      return data.contribution as SlambookContribution;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : String(err));
      return null;
    }
  }, [getSession]);

  // Thumbnails never prompt for a signature: they appear once a session exists.
  const fetchImage = useCallback(async (id: string): Promise<string | null> => {
    let token: string | null = null;
    try {
      const cached = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
      if (cached?.address === walletAddress && cached.expiresAt > Date.now()) token = cached.token;
    } catch {
      // ignore
    }
    if (!token) return null;
    const res = await fetch(`/api/contributions/${encodeURIComponent(id)}/image`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    return URL.createObjectURL(await res.blob());
  }, [walletAddress]);

  // ── Connect / disconnect ────────────────────────────────────────
  const disconnect = useCallback(async () => {
    try {
      if (activeWalletId === 'pera') await peraRef.current?.disconnect();
      if (activeWalletId === 'defly') await deflyRef.current?.disconnect();
    } catch {
      // ignore
    }
    setWalletAddress(null);
    setActiveWalletId(null);
    setAlgoBalance(null);
    setUsdcBaseUnits(null);
    setUsdcOptedIn(null);
    setAuthError(null);
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('slambook_wallet_type');
  }, [activeWalletId]);

  const adopt = useCallback((address: string, type: AlgorandWalletType) => {
    setWalletAddress(address);
    setActiveWalletId(type);
    localStorage.setItem('slambook_wallet_type', type);
    void readAccount(address);
    void fetch('/api/users/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ walletAddress: address, network: 'testnet' }),
    }).catch(() => {});
  }, [readAccount]);

  const connectWallet = useCallback(async (type: AlgorandWalletType): Promise<boolean> => {
    setAuthError(null);
    setIsConnecting(true);
    try {
      let accounts: string[] = [];
      if (type === 'pera') {
        const pera = getPera();
        accounts = await pera.connect();
        pera.connector?.on('disconnect', () => void disconnect());
      } else if (type === 'defly') {
        const defly = getDefly();
        accounts = await defly.connect();
        defly.connector?.on('disconnect', () => void disconnect());
      } else if (type === 'lute') {
        accounts = await getLute().connect(ALGORAND.genesisId);
      } else {
        const w = window as unknown as { algorand?: { enable: () => Promise<{ accounts?: string[] }> } };
        if (!w.algorand) throw new Error('No Algorand browser extension found.');
        accounts = (await w.algorand.enable()).accounts ?? [];
      }
      const address = accounts[0];
      if (!address || !algosdk.isValidAddress(address)) throw new Error('The wallet returned no account.');
      adopt(address, type);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!isUserCancel(message)) setAuthError(message);
      return false;
    } finally {
      setIsConnecting(false);
    }
  }, [getPera, getDefly, getLute, disconnect, adopt]);

  // Silent reconnect for wallets that support it.
  useEffect(() => {
    (async () => {
      // DEV ONLY: view the dashboard with a read-only address and the mock API (scripts/mock-api.ts).
      const demo = import.meta.env.DEV ? new URLSearchParams(location.search).get('demoWallet') : null;
      if (demo) {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ address: demo, token: 'demo', expiresAt: Date.now() + 3.6e6 }));
        adopt(demo, 'pera');
        setReady(true);
        return;
      }
      const stored = localStorage.getItem('slambook_wallet_type') as AlgorandWalletType | null;
      try {
        if (stored === 'pera') {
          const a = await getPera().reconnectSession();
          if (a?.[0]) adopt(a[0], 'pera');
        } else if (stored === 'defly') {
          const a = await getDefly().reconnectSession();
          if (a?.[0]) adopt(a[0], 'defly');
        }
      } catch {
        localStorage.removeItem('slambook_wallet_type');
      }
      setReady(true);
    })();
  }, [getPera, getDefly, adopt]);

  const clearError = useCallback(() => setAuthError(null), []);

  const value: WalletAuthContextType = useMemo(() => ({
    ready,
    walletAddress,
    activeWalletId,
    isConnecting,
    algoBalance,
    usdcBaseUnits,
    usdcOptedIn,
    connectWallet,
    disconnect,
    enableUsdc,
    contributions,
    refreshContributions,
    uploadPage,
    fetchImage,
    authError,
    clearError,
  }), [ready, walletAddress, activeWalletId, isConnecting, algoBalance, usdcBaseUnits, usdcOptedIn, connectWallet,
    disconnect, enableUsdc, contributions, refreshContributions, uploadPage, fetchImage, authError, clearError]);

  return <WalletAuthContext.Provider value={value}>{children}</WalletAuthContext.Provider>;
}
