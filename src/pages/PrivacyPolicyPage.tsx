import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck, Lock, EyeOff, Database,
  ArrowLeft, Check, AlertCircle, RefreshCw, FileText
} from 'lucide-react';

export function PrivacyPolicyPage() {
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = "Slambook Protocol Privacy Policy & Data Sovereign Charter";
  }, []);

  const handleClearLocalData = () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('slambook_')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
      setCleared(true);
      setTimeout(() => setCleared(false), 3000);
    } catch (err) {
      console.error('Error clearing local data:', err);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* ── Top Header ────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur-md border-b border-border">
        <div className="max-w-[68rem] mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2 group text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="w-4 h-4" />
              <span className="t-mono text-[11px] uppercase tracking-wide">Return to App</span>
            </Link>
            <span className="text-border">/</span>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-primary" />
              <span className="t-serif text-[14px] font-semibold text-foreground">Privacy Policy</span>
              <span className="t-mono text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold uppercase">v2.1 Algorand Spec</span>
            </div>
          </div>

          <div className="flex items-center gap-4 t-mono text-[11px] text-muted-foreground">
            <span>Last Revised: August 2026</span>
          </div>
        </div>
      </header>

      {/* ── Main Legal Document Body ───────────────────────────────── */}
      <main className="flex-grow py-16 px-6">
        <article className="max-w-[52rem] mx-auto space-y-12">

          {/* Header */}
          <header className="border-b border-border pb-8 space-y-3">
            <p className="t-mono text-[11px] tracking-[0.15em] uppercase text-primary flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              Sovereign Data Governance &middot; Zero-Knowledge Policy
            </p>
            <h1 className="t-serif text-3xl sm:text-4xl font-normal leading-[1.2] text-foreground">
              Slambook Protocol Privacy Policy &amp; Sovereign Data Charter
            </h1>
            <p className="text-[14px] text-muted-foreground leading-relaxed pt-1">
              This Privacy Policy explains how the Slambook decentralized protocol (&ldquo;Slambook&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;) interacts with your sovereign cryptographic identity, physical book archival submissions, local browser storage, and Algorand on-chain interactions.
            </p>
          </header>

          {/* Policy Summary Callout Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-sm border border-border bg-card space-y-2">
              <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-semibold">
                <EyeOff className="w-4 h-4" />
                Zero Personal Profiles
              </div>
              <p className="text-[12px] text-muted-foreground leading-relaxed">
                We do not request or store real names, email addresses, passwords, phone numbers, or government identifiers.
              </p>
            </div>

            <div className="p-4 rounded-sm border border-border bg-card space-y-2">
              <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-semibold">
                <Lock className="w-4 h-4" />
                Non-Custodial Keys
              </div>
              <p className="text-[12px] text-muted-foreground leading-relaxed">
                Your private keys remain exclusively within your Algorand Wallet (Pera, Defly, Lute). We have zero access to your cryptographic key material.
              </p>
            </div>

            <div className="p-4 rounded-sm border border-border bg-card space-y-2">
              <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-semibold">
                <Database className="w-4 h-4" />
                Local Storage Isolation
              </div>
              <p className="text-[12px] text-muted-foreground leading-relaxed">
                Session history and draft submissions are stored locally in your browser and can be erased by you at any time.
              </p>
            </div>
          </div>

          {/* Section 1: Non-Custodial Architecture & Principles */}
          <section className="space-y-4">
            <h2 className="t-serif text-xl font-medium text-foreground flex items-center gap-2">
              <span className="t-mono text-xs text-primary">01.</span>
              Decentralized Non-Custodial Architecture
            </h2>
            <div className="text-[14px] leading-[1.8] text-muted-foreground space-y-3">
              <p>
                Slambook is engineered as a non-custodial decentralized application (dApp). Unlike legacy centralized platforms, Slambook does not maintain centralized user account databases, password stores, or identity tracking graphs.
              </p>
              <p>
                Authentication occurs purely client-side through your sovereign Algorand wallet (e.g., <strong>Pera Wallet</strong>, <strong>Defly Wallet</strong>, <strong>Lute Wallet</strong>, or standard Web3 extensions). Your public 58-character Algorand Base32 address serves as your sole pseudonymized cryptographic identifier across the protocol.
              </p>
            </div>
          </section>

          {/* Section 2: Data We Process */}
          <section className="space-y-4">
            <h2 className="t-serif text-xl font-medium text-foreground flex items-center gap-2">
              <span className="t-mono text-xs text-primary">02.</span>
              Information Processed by the Protocol
            </h2>
            <div className="text-[14px] leading-[1.8] text-muted-foreground space-y-3">
              <p>When you interact with Slambook, the protocol handles the following limited categories of data:</p>
              
              <div className="space-y-3 pl-4 border-l-2 border-border">
                <div>
                  <h4 className="text-foreground font-medium text-[14px]">A. Public On-Chain Ledger Data</h4>
                  <p className="text-[13px]">
                    Public Algorand 58-character wallet addresses, transaction IDs, smart contract interactions, native ALGO token balance queries, and Ed25519 cryptographic signatures. <em>Note: All transactions broadcast to public blockchain networks (e.g., Algorand Mainnet) are inherently public and permanent.</em>
                  </p>
                </div>

                <div>
                  <h4 className="text-foreground font-medium text-[14px]">B. Physical Artifact &amp; Marginalia Submissions</h4>
                  <p className="text-[13px]">
                    Book metadata (titles, authors, publication years), transcription annotations, pencil note extracts, rarity scoring assessments, and cryptographic SHA-256 content commitments voluntarily submitted through the preservation dashboard.
                  </p>
                </div>

                <div>
                  <h4 className="text-foreground font-medium text-[14px]">C. Local Browser Storage</h4>
                  <p className="text-[13px]">
                    Client-side `localStorage` keys scoped to your Algorand wallet address (e.g., `slambook_wallet_connected`, `slambook_contribs_...`) to preserve your submission history across page reloads without transmitting your records to centralized servers.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Information We Never Collect */}
          <section className="space-y-4">
            <h2 className="t-serif text-xl font-medium text-foreground flex items-center gap-2">
              <span className="t-mono text-xs text-primary">03.</span>
              Information We Strictly Never Collect
            </h2>
            <div className="p-4 rounded-sm border border-destructive/20 bg-destructive/5 text-[13px] leading-relaxed text-foreground space-y-2">
              <p className="font-semibold text-destructive flex items-center gap-1.5 font-mono text-[11px] uppercase">
                <AlertCircle className="w-4 h-4" />
                Zero-Knowledge Privacy Boundaries
              </p>
              <ul className="space-y-1 list-disc list-inside text-muted-foreground">
                <li><strong className="text-foreground">Private Keys &amp; Seed Phrases:</strong> We never request, process, or store 25-word Algorand recovery phrases or hardware wallet credentials.</li>
                <li><strong className="text-foreground">Personal Identity:</strong> No real names, legal names, government IDs, postal addresses, or phone numbers.</li>
                <li><strong className="text-foreground">Third-Party Tracking:</strong> No tracking pixels, cross-site advertiser cookies, fingerprinting scripts, or telemetry data brokers.</li>
              </ul>
            </div>
          </section>

          {/* Section 4: How Data is Used */}
          <section className="space-y-4">
            <h2 className="t-serif text-xl font-medium text-foreground flex items-center gap-2">
              <span className="t-mono text-xs text-primary">04.</span>
              Purpose of Data Processing
            </h2>
            <div className="text-[14px] leading-[1.8] text-muted-foreground space-y-3">
              <p>The limited data handled by Slambook is processed strictly for the following functional purposes:</p>
              <ul className="space-y-2 list-disc list-inside pl-2 text-[13px]">
                <li><strong className="text-foreground">AI Corpus Ingestion &amp; Provenance:</strong> Structuring physical marginalia into machine-readable datasets for training foundation models.</li>
                <li><strong className="text-foreground">Autonomous Agent Consensus:</strong> Auditing submitted fragments for linguistic entropy, historical scarcity, and algorithmic token valuation.</li>
                <li><strong className="text-foreground">X402 Autonomous Micro-Settlement:</strong> Facilitating direct machine-to-human micro-payments via Algorand pure proof-of-stake network to your connected wallet.</li>
              </ul>
            </div>
          </section>

          {/* Section 5: Public Blockchain Transparency Notice */}
          <section className="space-y-4">
            <h2 className="t-serif text-xl font-medium text-foreground flex items-center gap-2">
              <span className="t-mono text-xs text-primary">05.</span>
              Public Blockchain Transparency &amp; Immutability
            </h2>
            <div className="text-[14px] leading-[1.8] text-muted-foreground space-y-3">
              <p>
                Please be aware that by interacting with public blockchain networks (such as Algorand Mainnet or Testnet), your public wallet address and any on-chain transactions or token settlements are broadcast to decentralized validator nodes and recorded permanently on a public ledger.
              </p>
              <p>
                These records are public, globally accessible, and immutable. Slambook does not control, cannot modify, and cannot delete transactions once confirmed by decentralized consensus.
              </p>
            </div>
          </section>

          {/* Section 6: User Rights & Local Data Erasure */}
          <section className="space-y-4">
            <h2 className="t-serif text-xl font-medium text-foreground flex items-center gap-2">
              <span className="t-mono text-xs text-primary">06.</span>
              Your Sovereign Rights &amp; Local Data Erasure
            </h2>
            <div className="text-[14px] leading-[1.8] text-muted-foreground space-y-3">
              <p>
                In alignment with sovereign data principles and international data standards (including GDPR and CCPA non-custodial guidelines), you retain total control over your local browser data:
              </p>
              <div className="p-4 rounded-sm border border-border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h4 className="t-serif text-[15px] font-medium text-foreground">Exercise Right to Local Erasure</h4>
                  <p className="text-[12px] text-muted-foreground">
                    Purge all local session tokens, cached contributions, and wallet connection state from your browser.
                  </p>
                </div>
                <button
                  onClick={handleClearLocalData}
                  className="t-mono text-[11px] tracking-wide px-4 py-2.5 rounded-sm bg-foreground text-background hover:bg-primary transition-colors shrink-0 flex items-center gap-2 cursor-pointer"
                >
                  {cleared ? <Check className="w-3.5 h-3.5 text-primary" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  {cleared ? 'Local Data Purged' : 'Purge Local Browser Data'}
                </button>
              </div>
            </div>
          </section>

          {/* Section 7: Third-Party Infrastructure */}
          <section className="space-y-4">
            <h2 className="t-serif text-xl font-medium text-foreground flex items-center gap-2">
              <span className="t-mono text-xs text-primary">07.</span>
              Third-Party Nodes &amp; Infrastructure
            </h2>
            <div className="text-[14px] leading-[1.8] text-muted-foreground space-y-3">
              <p>
                Slambook interacts with public Algorand nodes (e.g. `mainnet-api.algonode.cloud`) to query on-chain account balances and broadcast transactions. When using Pera Wallet, Defly Wallet, Lute Wallet, or third-party web3 extensions, your interactions are also subject to their respective privacy terms and security policies.
              </p>
            </div>
          </section>

          {/* Section 8: Governance & Policy Amendments */}
          <section className="space-y-4">
            <h2 className="t-serif text-xl font-medium text-foreground flex items-center gap-2">
              <span className="t-mono text-xs text-primary">08.</span>
              Amendments &amp; Protocol Governance
            </h2>
            <div className="text-[14px] leading-[1.8] text-muted-foreground space-y-3">
              <p>
                Any updates to this Privacy Policy will be reflected on this page with an updated revision date. As the Slambook decentralized autonomous network evolves, community protocol improvement proposals (PIPs) will govern future updates to data handling specifications.
              </p>
            </div>
          </section>

          {/* Footer of Policy */}
          <footer className="pt-8 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 t-mono text-[11px] text-muted-foreground">
            <div className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-primary" />
              <span>Project Slambook Sovereign Data Charter &middot; Algorand Ecosystem</span>
            </div>
            <div className="flex items-center gap-4">
              <Link to="/docs" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                Protocol Architecture &rarr;
              </Link>
              <Link to="/" className="hover:text-foreground transition-colors">
                Launch App
              </Link>
            </div>
          </footer>

        </article>
      </main>
    </div>
  );
}
