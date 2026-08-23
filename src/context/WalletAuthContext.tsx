import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import type { ReactNode } from 'react';
import algosdk from 'algosdk';
import { PeraWalletConnect } from '@perawallet/connect';
import { DeflyWalletConnect } from '@blockshake/defly-connect';
import LuteConnect from 'lute-connect';
import {
  ALGORAND_NETWORKS,
  DEFAULT_ALGORAND_NETWORK,
  type AlgorandNetwork,
} from '../config/algorand';
import type {
  SlambookContribution,
  WalletAuthContextType,
  AlgorandWalletType,
} from '../types/slambook';
import { WalletAuthContext } from './walletContextDefinition';

export function WalletAuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [activeWalletId, setActiveWalletId] = useState<AlgorandWalletType | null>(null);
  const [network, setNetwork] = useState<AlgorandNetwork>(DEFAULT_ALGORAND_NETWORK);
  const [balance, setBalance] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // References to singleton wallet connector instances
  const peraWalletRef = useRef<PeraWalletConnect | null>(null);
  const deflyWalletRef = useRef<DeflyWalletConnect | null>(null);
  const luteWalletRef = useRef<LuteConnect | null>(null);

  // Initialize wallet connectors lazily
  const getPera = useCallback(() => {
    if (!peraWalletRef.current) {
      peraWalletRef.current = new PeraWalletConnect({
        shouldShowSignTxnToast: true,
      });
    }
    return peraWalletRef.current;
  }, []);

  const getDefly = useCallback(() => {
    if (!deflyWalletRef.current) {
      deflyWalletRef.current = new DeflyWalletConnect({
        shouldShowSignTxnToast: true,
      });
    }
    return deflyWalletRef.current;
  }, []);

  const getLute = useCallback(() => {
    if (!luteWalletRef.current) {
      luteWalletRef.current = new LuteConnect('Slambook');
    }
    return luteWalletRef.current;
  }, []);

  const networkConfig = useMemo(() => {
    return ALGORAND_NETWORKS[network] || ALGORAND_NETWORKS.mainnet;
  }, [network]);

  // Fetch native ALGO balance from Algorand node (algod v2)
  const fetchBalance = useCallback(async (address: string, currentNetwork: AlgorandNetwork) => {
    if (!address || !algosdk.isValidAddress(address)) {
      setBalance('0.0000');
      return;
    }

    try {
      const cfg = ALGORAND_NETWORKS[currentNetwork] || ALGORAND_NETWORKS.mainnet;
      const algodClient = new algosdk.Algodv2(cfg.algodToken, cfg.algodUrl, cfg.algodPort);
      const accountInfo = await algodClient.accountInformation(address).do();

      if (accountInfo && typeof accountInfo.amount === 'bigint') {
        const algos = Number(accountInfo.amount) / 1e6;
        setBalance(algos.toFixed(4));
      } else if (accountInfo && typeof (accountInfo as any).amount === 'number') {
        const algos = (accountInfo as any).amount / 1e6;
        setBalance(algos.toFixed(4));
      } else {
        setBalance('0.0000');
      }
    } catch (err) {
      console.warn('[Algorand Node] Failed to fetch account balance:', err);
      setBalance('0.0000');
    }
  }, []);

  // Sync connected wallet address with PostgreSQL database (1 user = 1 entry)
  const syncUserWithDb = useCallback(async (address: string, currentNetwork: AlgorandNetwork) => {
    try {
      await fetch('/api/users/connect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-wallet-address': address,
        },
        body: JSON.stringify({
          walletAddress: address,
          network: currentNetwork,
        }),
      });
    } catch (err) {
      console.warn('[Neon DB User Sync]:', err);
    }
  }, []);

  // Rewards settle as testnet USDC (asset 10458941). An ASA transfer to a wallet
  // that never opted into the asset fails facilitator simulation, so we ask the
  // user's own wallet to sign a 0-amount self opt-in right after connecting.
  const ensureRewardOptIn = useCallback(async (
    address: string,
    walletType: AlgorandWalletType,
    currentNetwork: AlgorandNetwork,
    silent = true
  ): Promise<boolean> => {
    const cfg = ALGORAND_NETWORKS[currentNetwork] || ALGORAND_NETWORKS.mainnet;
    if (!cfg.isTestnet) {
      if (!silent) setAuthError('USDC rewards settle on testnet - switch the network toggle to testnet first.');
      return false;
    }
    try {
      const algodClient = new algosdk.Algodv2(cfg.algodToken, cfg.algodUrl, cfg.algodPort);
      const info: any = await algodClient.accountInformation(address).do();
      const assets: Array<Record<string, any>> = info.assets || [];
      const alreadyOptedIn = assets.some((a) => String(a.assetId ?? a['asset-id']) === '10458941');
      if (alreadyOptedIn) return true;

      const params = await algodClient.getTransactionParams().do();
      const optInTxn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
        sender: address,
        receiver: address,
        assetIndex: BigInt(10458941),
        amount: BigInt(0),
        note: new TextEncoder().encode('Slambook USDC reward opt-in'),
        suggestedParams: params,
      });
      const txnBytes = optInTxn.toByte();
      const txnB64 = (() => {
        let s = '';
        for (let i = 0; i < txnBytes.length; i++) s += String.fromCharCode(txnBytes[i]);
        return btoa(s);
      })();

      let signedBytes: Uint8Array | null = null;
      if (walletType === 'pera' && peraWalletRef.current) {
        const res = await peraWalletRef.current.signTransaction([[{ txn: optInTxn }]], address);
        signedBytes = res?.[0] ?? null;
      } else if (walletType === 'defly' && deflyWalletRef.current) {
        const res = await (deflyWalletRef.current as any).signTransaction([[{ txn: optInTxn }]], address);
        signedBytes = res?.[0] ?? null;
      } else if (walletType === 'lute' && luteWalletRef.current) {
        const res = await luteWalletRef.current.signTxns([{ txn: txnB64 }]);
        signedBytes = res?.[0] ?? null;
      } else if (walletType === 'injected') {
        const anyWin = typeof window !== 'undefined' ? (window as any) : null;
        const provider = anyWin?.algorand ?? anyWin?.algoSigner;
        if (provider?.signTxns) {
          const res = await provider.signTxns([{ txn: txnB64 }]);
          const first = Array.isArray(res) ? res[0] : null;
          const signedB64 = typeof first === 'string' ? first : first?.signedTxn;
          signedBytes = signedB64
            ? new Uint8Array(atob(signedB64).split('').map((c) => c.charCodeAt(0)))
            : null;
        }
      }

      if (!signedBytes) {
        if (!silent) setAuthError('The wallet did not return a signed opt-in transaction.');
        return false;
      }
      await algodClient.sendRawTransaction(signedBytes).do();
      console.log('[Slambook] USDC reward opt-in submitted for', address);
      return true;
    } catch (err: any) {
      const message = err?.message || String(err);
      console.warn('[Slambook] USDC reward opt-in skipped:', message);
      if (!silent) setAuthError(`USDC opt-in failed: ${message}`);
      return false;
    }
  }, []);

  // Explicit, user-facing way to enable x402 USDC rewards (dashboard button)
  const enableUsdcRewards = useCallback(async (): Promise<boolean> => {
    if (!walletAddress || !activeWalletId) {
      setAuthError('Connect an Algorand wallet first to enable USDC rewards.');
      return false;
    }
    return ensureRewardOptIn(walletAddress, activeWalletId, network, false);
  }, [walletAddress, activeWalletId, network, ensureRewardOptIn]);

  // Manage contributions per wallet address with DB sync & local storage cache
  const [contributions, setContributions] = useState<SlambookContribution[]>([]);

  useEffect(() => {
    if (walletAddress) {
      // Load local cache immediately
      try {
        const stored = localStorage.getItem(`slambook_contribs_${walletAddress}`);
        if (stored) setContributions(JSON.parse(stored));
      } catch {
        // ignore
      }

      // Fetch latest from backend API and enrich with settlement txIds
      (async () => {
        try {
          const res = await fetch(`/api/contributions?wallet=${encodeURIComponent(walletAddress)}`);
          const data = await res.json();
          if (!data?.success || !Array.isArray(data.contributions)) return;

          let contribs: SlambookContribution[] = data.contributions;

          // Merge on-chain settlement txIds so settled cards show the explorer link
          try {
            const sRes = await fetch(`/api/settlements?wallet=${encodeURIComponent(walletAddress)}`);
            const sData = await sRes.json();
            if (sData?.success && Array.isArray(sData.settlements)) {
              const byContrib = new Map<string, { txId?: string; x402TxId?: string; amountAlgo?: string }>();
              for (const s of sData.settlements) {
                if (s.contributionId && (s.txId || s.x402TxId)) {
                  byContrib.set(s.contributionId, { txId: s.txId, x402TxId: s.x402TxId, amountAlgo: s.amountAlgo });
                }
              }
              contribs = contribs.map((c) => {
                const m = byContrib.get(c.id);
                return m ? { ...c, settlementTxId: m.txId, settlementX402TxId: m.x402TxId, settlementAmountAlgo: m.amountAlgo } : c;
              });
            }
          } catch {
            // settlements are optional — don't block contributions
          }

          if (contribs.length > 0) {
            setContributions(contribs);
            localStorage.setItem(`slambook_contribs_${walletAddress}`, JSON.stringify(contribs));
          }
        } catch {
          // Graceful fallback
        }
      })();
    } else {
      setContributions([]);
    }
  }, [walletAddress]);

  // Request a single-use sign-in challenge from the backend
  const fetchChallenge = useCallback(async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/users/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, network }),
      });
      const data = await res.json();
      if (!res.ok || !data?.message) {
        throw new Error(data?.error || 'Failed to request authentication challenge.');
      }
      return data.message as string;
    } catch (err: any) {
      setAuthError(err?.message || 'Could not reach the authentication challenge endpoint.');
      return null;
    }
  }, [walletAddress, network]);

  // Request a challenge, sign it with the connected wallet, and return the
  // base64 Bearer credential. Real Ed25519 signatures only — no fallbacks.
  const createAuthToken = useCallback(async (): Promise<string | null> => {
    const message = await fetchChallenge();
    if (!message) return null;

    const messageBytes = new TextEncoder().encode(message);
    let signatureBase64: string;

    try {
      if (activeWalletId === 'pera' && peraWalletRef.current) {
        const signed = await peraWalletRef.current.signData(
          [{ data: messageBytes, message: 'Slambook Session Authentication' }],
          walletAddress!
        );
        if (!signed?.[0]) throw new Error('Pera returned an empty signature.');
        signatureBase64 = btoa(String.fromCharCode(...signed[0]));
      } else if (activeWalletId === 'defly' && deflyWalletRef.current) {
        const deflyInst = deflyWalletRef.current as any;
        if (typeof deflyInst.signData !== 'function') {
          throw new Error('Defly wallet does not expose data signing in this session.');
        }
        const signed = await deflyInst.signData(
          [{ data: messageBytes, message: 'Slambook Session Authentication' }],
          walletAddress!
        );
        if (!signed?.[0]) throw new Error('Defly returned an empty signature.');
        signatureBase64 = btoa(String.fromCharCode(...signed[0]));
      } else {
        throw new Error('The connected wallet does not support cryptographic message signing. Please use Pera or Defly.');
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Authentication signature failed or rejected.';
      if (!errMsg.includes('User rejected') && !errMsg.includes('cancelled') && !errMsg.includes('closed')) {
        setAuthError(errMsg);
      } else {
        setAuthError('Signature request was rejected.');
      }
      return null;
    }

    return btoa(JSON.stringify({ address: walletAddress, message, signature: signatureBase64 }));
  }, [fetchChallenge, activeWalletId, walletAddress]);

  const addContribution = useCallback(async (c: Omit<SlambookContribution, 'id' | 'submittedAt'>) => {
    if (!walletAddress) return false;
    const optimisticId = `ALGO-${Date.now().toString(36).toUpperCase()}`;
    const newContrib: SlambookContribution = {
      ...c,
      id: optimisticId,
      submittedAt: new Date().toISOString(),
      pendingSync: true,
    };

    // Optimistic UI update & local backup
    setContributions((prev) => {
      const updated = [newContrib, ...prev];
      localStorage.setItem(`slambook_contribs_${walletAddress}`, JSON.stringify(updated));
      return updated;
    });

    // Persist to database via authenticated API
    try {
      // Fresh single-use signed challenge for every write
      const token = await createAuthToken();
      if (!token) throw new Error('Wallet signature required — contribution not submitted. Please approve the signature request in your wallet.');

      const res = await fetch('/api/contributions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: c.title,
          author: c.author,
          type: c.type,
          annotation: c.annotation,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Submission failed (${res.status}).`);
      }

      // Reconcile with the authoritative server record (server-computed id/score/status)
      const serverContrib: SlambookContribution = {
        ...c,
        id: data.contribution.id,
        rarityScore: data.contribution.rarityScore,
        status: data.contribution.status,
        tokensEarned: data.contribution.tokensEarned,
        submittedAt: data.contribution.submittedAt,
        pendingSync: false,
      };
      setContributions((prev) => {
        const updated = prev.map((item) => (item.id === optimisticId ? serverContrib : item));
        localStorage.setItem(`slambook_contribs_${walletAddress}`, JSON.stringify(updated));
        return updated;
      });
      setAuthError(null);
      return true;
    } catch (err: any) {
      // Keep the local copy flagged as unsynced and LOUDLY surface the failure
      const message = err?.message || 'Backend sync failed.';
      console.warn('Backend sync deferred (persisted locally):', message);
      setAuthError(`NOT SUBMITTED: ${message} Your entry is saved locally only — use "Retry Submission" on the card.`);
      return false;
    }
  }, [walletAddress, createAuthToken]);

  const submitWithImage = useCallback(async (data: { title: string; author: string; type: 'pages' | 'marginalia' | 'memory'; imageFile: File }): Promise<{ ok: boolean; scoring?: any; ocr?: any }> => {
    if (!walletAddress) return { ok: false };
    const optimisticId = `ALGO-${Date.now().toString(36).toUpperCase()}`;
    const optimistic: SlambookContribution = {
      id: optimisticId,
      title: data.title,
      author: data.author,
      type: data.type,
      annotation: '[scanning image...]',
      rarityScore: 0,
      status: 'Pending',
      tokensEarned: 0,
      submittedAt: new Date().toISOString(),
      pendingSync: true,
    };
    setContributions((prev) => {
      const updated = [optimistic, ...prev];
      localStorage.setItem(`slambook_contribs_${walletAddress}`, JSON.stringify(updated));
      return updated;
    });

    try {
      const token = await createAuthToken();
      if (!token) throw new Error('Wallet signature required — please approve the signature request.');

      const form = new FormData();
      form.append('title', data.title);
      form.append('author', data.author);
      form.append('type', data.type);
      form.append('image', data.imageFile);

      const res = await fetch('/api/contributions/analyze', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || `Analysis failed (${res.status})${json?.details ? ': ' + json.details : ''}`);
      }

      const serverContrib: SlambookContribution = {
        id: json.contribution.id,
        title: json.contribution.title,
        author: json.contribution.author,
        type: json.contribution.type,
        annotation: json.contribution.annotation,
        rarityScore: json.contribution.rarityScore,
        status: json.contribution.status,
        tokensEarned: json.contribution.tokensEarned,
        submittedAt: json.contribution.submittedAt,
        pendingSync: false,
      };
      setContributions((prev) => {
        const updated = prev.map((item) => (item.id === optimisticId ? serverContrib : item));
        localStorage.setItem(`slambook_contribs_${walletAddress}`, JSON.stringify(updated));
        return updated;
      });
      setAuthError(null);
      return { ok: true, scoring: json.scoring, ocr: json.ocr };
    } catch (err: any) {
      const message = err?.message || 'Image analysis failed.';
      console.warn('[Analyze] failed:', message);
      setAuthError(`NOT SUBMITTED: ${message}`);
      // keep optimistic flagged for retry
      return { ok: false };
    }
  }, [walletAddress, createAuthToken]);

  // Retry a failed submission: drop the stale local copy and resubmit it
  const retryContribution = useCallback(async (id: string): Promise<boolean> => {
    if (!walletAddress) return false;
    const failed = contributions.find((item) => item.id === id);
    if (!failed || !failed.pendingSync) return false;

    setContributions((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      localStorage.setItem(`slambook_contribs_${walletAddress}`, JSON.stringify(updated));
      return updated;
    });

    const { pendingSync: _ignored, id: _oldId, submittedAt: _stamp, ...fields } = failed;
    return addContribution(fields);
  }, [walletAddress, contributions, addContribution]);

  // Settle an approved contribution via X402 (validation/term sheet are admin-driven)
  const advanceContribution = useCallback(async (
    id: string,
    action: 'settle'
  ): Promise<boolean> => {
    if (!walletAddress) return false;

    try {
      // The x402 reward settles as USDC — make sure the wallet opted in first,
      // otherwise the facilitator payment fails and only the ALGO fallback runs.
      if (action === 'settle' && activeWalletId) {
        await ensureRewardOptIn(walletAddress, activeWalletId, network);
      }

      const token = await createAuthToken();
      if (!token) throw new Error('Authentication required.');

      const res = await fetch(`/api/settlements/${id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setAuthError(data?.error || `Pipeline action '${action}' failed.`);
        return false;
      }

      // Reconcile local state with the server response
      let nextStatus: string | undefined;
      if (data.contribution?.status) {
        nextStatus = data.contribution.status;
      } else if (action === 'settle' && data.settled) {
        nextStatus = 'X402 Settled';
      }

      if (nextStatus) {
        setContributions((prev) => {
          const updated = prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  status: nextStatus as SlambookContribution['status'],
                  rarityScore: data.contribution?.rarityScore ?? item.rarityScore,
                  tokensEarned: data.contribution?.tokensEarned ?? item.tokensEarned,
                  settlementTxId: data.txId ?? item.settlementTxId,
                  settlementX402TxId: data.x402TxId ?? item.settlementX402TxId,
                  settlementAmountAlgo: data.txId
                    ? (Number(data.amountMicroAlgos) / 1e6).toFixed(6)
                    : item.settlementAmountAlgo,
                }
              : item
          );
          localStorage.setItem(`slambook_contribs_${walletAddress}`, JSON.stringify(updated));
          return updated;
        });
      }

      return true;
    } catch (err: any) {
      setAuthError(err?.message || `Pipeline action '${action}' failed.`);
      return false;
    }
  }, [walletAddress, activeWalletId, network, ensureRewardOptIn, createAuthToken]);

  // Disconnect active session
  const disconnect = useCallback(async () => {
    try {
      if (activeWalletId === 'pera' && peraWalletRef.current) {
        await peraWalletRef.current.disconnect().catch(() => {});
      } else if (activeWalletId === 'defly' && deflyWalletRef.current) {
        await deflyWalletRef.current.disconnect().catch(() => {});
      }
    } catch {
      // ignore
    } finally {
      setWalletAddress(null);
      setActiveWalletId(null);
      setBalance(null);
      setAuthError(null);
      localStorage.removeItem('slambook_wallet_connected');
      localStorage.removeItem('slambook_wallet_type');
    }
  }, [activeWalletId]);

  // Connect to a specific Algorand Wallet (Pera, Defly, Lute, Injected)
  const connectWallet = useCallback(async (walletType: AlgorandWalletType = 'pera') => {
    setAuthError(null);
    setIsConnecting(true);

    try {
      let accounts: string[] = [];

      if (walletType === 'pera') {
        const pera = getPera();
        accounts = await pera.connect();
        // Setup disconnect listener
        pera.connector?.on('disconnect', () => {
          disconnect();
        });
      } else if (walletType === 'defly') {
        const defly = getDefly();
        accounts = await defly.connect();
        defly.connector?.on('disconnect', () => {
          disconnect();
        });
      } else if (walletType === 'lute') {
        const lute = getLute();
        const cfg = ALGORAND_NETWORKS[network] || ALGORAND_NETWORKS.mainnet;
        accounts = await lute.connect(cfg.genesisId);
      } else if (walletType === 'injected') {
        const anyWin = typeof window !== 'undefined' ? (window as any) : null;
        if (anyWin?.algorand) {
          const resp = await anyWin.algorand.enable();
          accounts = resp?.accounts || [];
        } else if (anyWin?.algoSigner) {
          await anyWin.algoSigner.connect();
          const cfg = ALGORAND_NETWORKS[network] || ALGORAND_NETWORKS.mainnet;
          const ledgerName = cfg.isTestnet ? 'TestNet' : 'MainNet';
          const signerAccounts = await anyWin.algoSigner.accounts({ ledger: ledgerName });
          accounts = signerAccounts.map((a: any) => a.address);
        } else {
          throw new Error('No injected Algorand extension (Kibisis, AlgoSigner, etc.) detected in your browser.');
        }
      }

      if (!accounts || accounts.length === 0) {
        throw new Error(`No accounts received from ${walletType.toUpperCase()} wallet.`);
      }

      const selectedAddress = accounts[0];
      if (!algosdk.isValidAddress(selectedAddress)) {
        throw new Error(`Invalid Algorand address received: ${selectedAddress}`);
      }

      setWalletAddress(selectedAddress);
      setActiveWalletId(walletType);
      localStorage.setItem('slambook_wallet_connected', 'true');
      localStorage.setItem('slambook_wallet_type', walletType);

      await fetchBalance(selectedAddress, network);
      await syncUserWithDb(selectedAddress, network);
      void ensureRewardOptIn(selectedAddress, walletType, network);
    } catch (err: any) {
      console.error(`[Algorand ${walletType} Connect Error]`, err);
      // Suppress standard user rejection error noise
      const errMsg = err?.message || `Failed to connect ${walletType} wallet.`;
      if (!errMsg.includes('User rejected') && !errMsg.includes('cancelled') && !errMsg.includes('closed')) {
        setAuthError(errMsg);
      }
    } finally {
      setIsConnecting(false);
    }
    }, [network, getPera, getDefly, getLute, disconnect, fetchBalance, syncUserWithDb, ensureRewardOptIn]);

  // Silent auto-reconnect on mount if user previously authorized a wallet
  useEffect(() => {
    const init = async () => {
      const wasConnected = localStorage.getItem('slambook_wallet_connected') === 'true';
      const storedType = (localStorage.getItem('slambook_wallet_type') as AlgorandWalletType) || 'pera';
      const storedNetwork = (localStorage.getItem('slambook_network') as AlgorandNetwork) || DEFAULT_ALGORAND_NETWORK;

      setNetwork(storedNetwork);

      if (wasConnected) {
        try {
          if (storedType === 'pera') {
            const pera = getPera();
            const accounts = await pera.reconnectSession();
            if (accounts && accounts.length > 0 && algosdk.isValidAddress(accounts[0])) {
              const addr = accounts[0];
              setWalletAddress(addr);
              setActiveWalletId('pera');
              fetchBalance(addr, storedNetwork);
              syncUserWithDb(addr, storedNetwork);
              void ensureRewardOptIn(addr, 'pera', storedNetwork);
              pera.connector?.on('disconnect', () => disconnect());
            } else {
              localStorage.removeItem('slambook_wallet_connected');
            }
          } else if (storedType === 'defly') {
            const defly = getDefly();
            const accounts = await defly.reconnectSession();
            if (accounts && accounts.length > 0 && algosdk.isValidAddress(accounts[0])) {
              const addr = accounts[0];
              setWalletAddress(addr);
              setActiveWalletId('defly');
              fetchBalance(addr, storedNetwork);
              syncUserWithDb(addr, storedNetwork);
              void ensureRewardOptIn(addr, 'defly', storedNetwork);
              defly.connector?.on('disconnect', () => disconnect());
            } else {
              localStorage.removeItem('slambook_wallet_connected');
            }
          } else if (storedType === 'lute') {
            // Lute exposes no silent reconnect/session API; require manual reconnect
            localStorage.removeItem('slambook_wallet_connected');
          } else if (storedType === 'injected') {
            const anyWin = typeof window !== 'undefined' ? (window as any) : null;
            if (anyWin?.algorand) {
              const resp = await anyWin.algorand.enable().catch(() => null);
              if (resp?.accounts && resp.accounts.length > 0) {
                const addr = resp.accounts[0];
                setWalletAddress(addr);
                setActiveWalletId('injected');
                fetchBalance(addr, storedNetwork);
                syncUserWithDb(addr, storedNetwork);
                void ensureRewardOptIn(addr, 'injected', storedNetwork);
              }
            }
          }
        } catch (err) {
          console.warn('[Auto-reconnect error]', err);
          localStorage.removeItem('slambook_wallet_connected');
        }
      }
      setReady(true);
    };

    init();
  }, [getPera, getDefly, disconnect, fetchBalance, syncUserWithDb, ensureRewardOptIn]);

  // Switch between Algorand Mainnet and Testnet
  const switchNetwork = useCallback((targetNetwork: AlgorandNetwork) => {
    setNetwork(targetNetwork);
    localStorage.setItem('slambook_network', targetNetwork);
    if (walletAddress) {
      fetchBalance(walletAddress, targetNetwork);
      syncUserWithDb(walletAddress, targetNetwork);
    }
  }, [walletAddress, fetchBalance, syncUserWithDb]);

  // Refresh balance manually
  const refreshBalance = useCallback(async () => {
    if (walletAddress) {
      await fetchBalance(walletAddress, network);
    }
  }, [walletAddress, network, fetchBalance]);

  // Sign cryptographic authentication challenge
  // Returns { address, message, signature } for display/inspection purposes.
  const signAuthMessage = useCallback(async () => {
    if (!walletAddress) {
      setAuthError('Please connect your Algorand wallet first.');
      return null;
    }

    const token = await createAuthToken();
    if (!token) return null;

    try {
      const payload = JSON.parse(atob(token));
      return { address: payload.address, message: payload.message, signature: payload.signature };
    } catch {
      return null;
    }
  }, [walletAddress, createAuthToken]);

  const clearError = useCallback(() => setAuthError(null), []);

  const value: WalletAuthContextType = useMemo(() => ({
    ready,
    authenticated: Boolean(walletAddress),
    walletAddress,
    walletType: activeWalletId,
    balance,
    network,
    networkName: networkConfig.name,
    isConnecting,
    activeWalletId,
    connectWallet,
    disconnect,
    switchNetwork,
    signAuthMessage,
    contributions,
    addContribution,
    submitWithImage,
    retryContribution,
    advanceContribution,
    enableUsdcRewards,
    authError,
    clearError,
    refreshBalance,
  }), [
    ready,
    walletAddress,
    activeWalletId,
    balance,
    network,
    networkConfig.name,
    isConnecting,
    connectWallet,
    disconnect,
    switchNetwork,
    signAuthMessage,
      contributions,
      addContribution,
      submitWithImage,
      retryContribution,
      advanceContribution,
      enableUsdcRewards,
    authError,
    clearError,
    refreshBalance,
  ]);

  return (
    <WalletAuthContext.Provider value={value}>
      {children}
    </WalletAuthContext.Provider>
  );
}
