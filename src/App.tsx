import { useState, useEffect } from 'react';
import { Routes, Route, Link, useNavigate, Navigate } from 'react-router-dom';
import AdminPage from './pages/AdminPage';
import {
  BookOpen, ArrowDown, ArrowRight, LogOut,
  FileQuestion, WifiOff, RotateCw, Inbox, Search, Wallet, ShieldCheck,
  CheckCircle, Copy, Code, AlertCircle, ExternalLink, RefreshCw, Check,
  Cpu, Zap, Globe, ChevronRight, X
} from 'lucide-react';
import { useSlambookAuth } from './hooks/useSlambookAuth';
import type { AlgorandWalletType } from './types/slambook';
import {
  ALGORAND_NETWORKS,
  SUPPORTED_WALLETS,
} from './config/algorand';
import { DocsPage } from './pages/DocsPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';

/* ── Algorand & Wallet Icons ──────────────────────────────────────── */

function AlgorandIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M13.43 2.5a.75.75 0 0 0-.7.49L7.4 17.5H4.25a.75.75 0 0 0 0 1.5h3.9a.75.75 0 0 0 .7-.49l1.83-5.26 3.65 5.25a.75.75 0 0 0 .62.32h4.9a.75.75 0 0 0 .61-1.18L14.7 9.8l1.7-4.88a.75.75 0 0 0-.7-1.02h-2.27zm-.26 3.01l-2.03 5.8 4.7 6.69h-3.08l-2.8-4.02a.75.75 0 0 0-.62-.32.75.75 0 0 0-.7.51l-1.07 3.08H5.97l4.78-13.74h1.72z" />
    </svg>
  );
}

function PeraWalletIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <rect width="24" height="24" rx="6" fill="#FFE853" />
      <path d="M7 6.5H13.2C15.85 6.5 17.5 8.1 17.5 10.4C17.5 12.7 15.85 14.3 13.2 14.3H10V18H7V6.5ZM10 9.2V11.6H13.1C14.2 11.6 14.8 11.1 14.8 10.4C14.8 9.7 14.2 9.2 13.1 9.2H10Z" fill="#111111" />
    </svg>
  );
}

function DeflyWalletIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <rect width="24" height="24" rx="6" fill="#18181B" />
      <path d="M12 4L18 8V16L12 20L6 16V8L12 4Z" stroke="#38BDF8" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 8L15 10V14L12 16L9 14V10L12 8Z" fill="#38BDF8" />
    </svg>
  );
}

function LuteWalletIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <rect width="24" height="24" rx="6" fill="#10B981" />
      <circle cx="12" cy="14" r="5" stroke="#FFFFFF" strokeWidth="2" />
      <path d="M12 4V9" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      <path d="M10 5H14" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="14" r="2" fill="#FFFFFF" />
    </svg>
  );
}

function InjectedWalletIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

export function WalletIconPicker({ type, className = "w-4 h-4" }: { type: AlgorandWalletType | null; className?: string }) {
  switch (type) {
    case 'pera':
      return <PeraWalletIcon className={className} />;
    case 'defly':
      return <DeflyWalletIcon className={className} />;
    case 'lute':
      return <LuteWalletIcon className={className} />;
    case 'injected':
      return <InjectedWalletIcon className={className} />;
    default:
      return <AlgorandIcon className={className} />;
  }
}

/* ── Algorand Multi-Wallet Modal ─────────────────────────────────── */

export function WalletModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { connectWallet, isConnecting, authError, clearError, network, switchNetwork } = useSlambookAuth();
  const [selectedWallet, setSelectedWallet] = useState<AlgorandWalletType | null>(null);

  if (!isOpen) return null;

  const handleConnect = async (walletId: AlgorandWalletType) => {
    setSelectedWallet(walletId);
    try {
      await connectWallet(walletId);
      onClose();
    } catch {
      // Handled in context
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-card border border-border rounded-lg shadow-2xl p-6 sm:p-8 space-y-6">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-primary/10 flex items-center justify-center text-primary">
              <AlgorandIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="t-serif text-lg font-semibold text-foreground">Connect Algorand Wallet</h2>
              <p className="text-[11px] text-muted-foreground t-mono">Select your preferred sovereign wallet</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Network Picker */}
        <div className="flex items-center justify-between p-2.5 rounded bg-muted/60 text-xs">
          <span className="text-muted-foreground font-mono">Algorand Network:</span>
          <div className="flex gap-1.5 font-mono text-[11px]">
            <button
              onClick={() => switchNetwork('mainnet')}
              className={`px-2.5 py-1 rounded transition-colors ${
                network === 'mainnet'
                  ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Mainnet
            </button>
            <button
              onClick={() => switchNetwork('testnet')}
              className={`px-2.5 py-1 rounded transition-colors ${
                network === 'testnet'
                  ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Testnet
            </button>
          </div>
        </div>

        {/* Error Notification */}
        {authError && (
          <div className="p-3 rounded bg-destructive/10 border border-destructive/30 flex items-start gap-2 text-xs text-destructive">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-grow">
              <p className="font-semibold">Connection Error</p>
              <p className="opacity-90">{authError}</p>
            </div>
            <button onClick={clearError} className="font-mono text-sm leading-none">&times;</button>
          </div>
        )}

        {/* Wallet Options List */}
        <div className="space-y-3">
          {SUPPORTED_WALLETS.map((w) => (
            <button
              key={w.id}
              onClick={() => handleConnect(w.id)}
              disabled={isConnecting}
              className="w-full flex items-center justify-between p-3.5 rounded-md border border-border bg-background hover:border-primary/60 hover:bg-primary/5 transition-all text-left group disabled:opacity-60"
            >
              <div className="flex items-center gap-3.5">
                <WalletIconPicker type={w.id} className="w-7 h-7 shrink-0" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="t-serif text-[14px] font-medium text-foreground group-hover:text-primary transition-colors">
                      {w.name}
                    </span>
                    <span className="t-mono text-[9px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                      {w.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-tight mt-0.5">
                    {w.description}
                  </p>
                </div>
              </div>
              <div className="shrink-0 pl-2">
                {isConnecting && selectedWallet === w.id ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Footer info */}
        <div className="pt-2 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground font-mono">
          <span className="flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" /> Pure Non-Custodial
          </span>
          <a
            href="https://algorand.co/ecosystem"
            target="_blank"
            rel="noreferrer"
            className="hover:text-primary transition-colors inline-flex items-center gap-1"
          >
            Get a Wallet <ExternalLink className="w-3 h-3" />
          </a>
        </div>

      </div>
    </div>
  );
}

/* ── App Shell ────────────────────────────────────────────────────── */

export function App() {
  return <AppShell />;
}

function AppShell() {
  const [scrolled, setScrolled] = useState(false);
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const {
    authenticated,
    walletAddress,
    walletType,
    balance,
    network,
    disconnect
  } = useSlambookAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 32);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const formatAddress = (addr: string | null) => {
    if (!addr) return null;
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <WalletModal
        isOpen={isWalletModalOpen}
        onClose={() => setIsWalletModalOpen(false)}
      />

      {/* ── Navbar ──────────────────────────────────────────────── */}
      <header
        className={`sticky top-0 z-40 transition-all duration-300 ${scrolled
          ? 'bg-background/95 backdrop-blur-md border-b border-border shadow-[0_1px_3px_rgba(74,63,53,0.06)]'
          : 'bg-transparent border-b border-transparent'
          }`}
      >
        <nav className="max-w-[72rem] mx-auto px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 group">
            <BookOpen className="w-[18px] h-[18px] text-primary transition-transform duration-200 group-hover:rotate-[-4deg]" />
            <span className="t-serif text-[15px] font-semibold tracking-tight text-foreground">
              Slambook
            </span>
          </Link>

          <div className="hidden md:flex items-center gap-8 t-mono text-[11px] tracking-wide uppercase text-muted-foreground">
            <a href="/#how" className="hover:text-foreground transition-colors">Process</a>
            <Link to="/lore" className="hover:text-foreground transition-colors">Lore</Link>
            {authenticated && (
              <Link to="/dashboard" className="hover:text-foreground transition-colors">Dashboard</Link>
            )}
          </div>

          <div className="flex items-center gap-3">
            {authenticated ? (
              <>
                <Link
                  to="/dashboard"
                  className="t-mono text-[11px] tracking-wide px-3.5 py-2 rounded-sm bg-primary text-primary-foreground hover:opacity-90 transition-opacity flex items-center gap-2.5 shadow-xs"
                >
                  <WalletIconPicker type={walletType} className="w-3.5 h-3.5" />
                  <span>{formatAddress(walletAddress)}</span>
                  {balance !== null && (
                    <span className="hidden sm:inline-block bg-background/20 px-2 py-0.5 rounded text-[10px] font-mono font-medium">
                      {balance} ALGO
                    </span>
                  )}
                  <span className="hidden md:inline-block px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-black/20 text-white/90">
                    {network === 'mainnet' ? 'Mainnet' : 'Testnet'}
                  </span>
                </Link>
                <button
                  onClick={async () => { await disconnect(); navigate('/'); }}
                  className="t-mono text-[11px] tracking-wide px-3 py-2 rounded-sm border border-border text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
                  title="Disconnect Algorand Wallet"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                onClick={() => setIsWalletModalOpen(true)}
                className="t-mono text-[11px] tracking-wide px-4 py-2 rounded-sm bg-primary text-primary-foreground hover:opacity-90 transition-opacity flex items-center gap-2 shadow-xs cursor-pointer"
              >
                <AlgorandIcon className="w-3.5 h-3.5" />
                Connect Algorand Wallet
              </button>
            )}
          </div>
        </nav>
      </header>

      {/* ── Routes ─────────────────────────────────────────────── */}
      <main className="flex-grow">
        <Routes>
          <Route path="/" element={<HomePage onOpenWalletModal={() => setIsWalletModalOpen(true)} />} />
          <Route path="/lore" element={<LorePage />} />
          <Route path="/docs" element={<DocsPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/auth" element={authenticated ? <Navigate to="/dashboard" /> : <AuthPage />} />
          <Route path="/dashboard" element={authenticated ? <DashboardPage onOpenWalletModal={() => setIsWalletModalOpen(true)} /> : <Navigate to="/auth" />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/error" element={<NetworkErrorPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      {/* ── Footer ──────────────────────────────────────────────── */}
      <footer className="py-16 px-6 bg-card border-t border-border">
        <div className="max-w-[72rem] mx-auto flex flex-col md:flex-row md:items-end justify-between gap-8">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <BookOpen className="w-4 h-4 text-primary" />
              <span className="t-serif text-[15px] font-semibold text-foreground">Slambook</span>
            </div>
            <p className="text-[12px] text-muted-foreground max-w-xs leading-relaxed">
              Preserving physical books, marginalia, and reader memory with decentralized AI validator agents &amp; autonomous Algorand X402 micro-settlements.
            </p>
          </div>
          <div className="flex flex-wrap gap-6 t-mono text-[11px] text-muted-foreground">
            <a href="/#how" className="hover:text-foreground transition-colors">Process</a>
            <Link to="/lore" className="hover:text-foreground transition-colors">Lore</Link>
            <Link
              to="/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors inline-flex items-center gap-1 font-semibold text-foreground/80 hover:text-foreground"
            >
              Docs <ExternalLink className="w-3 h-3 text-primary" />
            </Link>
            <Link to="/privacy" className="hover:text-foreground transition-colors">Privacy Policy</Link>
            {authenticated && <Link to="/dashboard" className="hover:text-foreground transition-colors">Dashboard</Link>}
            <Link to="/error" className="hover:text-foreground transition-colors">Network Status</Link>
          </div>
        </div>
        <div className="max-w-[72rem] mx-auto mt-12 pt-6 border-t border-border flex flex-col sm:flex-row justify-between t-mono text-[10px] text-muted-foreground/60">
          <span>&copy; 2026 Slambook &middot; Autonomous Knowledge Provenance Protocol on Algorand</span>
          <span>X402 Algorand Settlement Standard</span>
        </div>
      </footer>
    </div>
  );
}

/* ── Reusable Empty State ────────────────────────────────────────── */

function EmptyState({
  title = "No entries found",
  description = "No items match your criteria or nothing has been submitted yet.",
  actionLabel,
  onAction,
  icon: Icon = Inbox
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: any;
}) {
  return (
    <div className="border border-dashed border-border rounded-sm bg-card/60 p-12 text-center my-6">
      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center mx-auto mb-4 text-primary">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="t-serif text-base font-normal text-foreground mb-1">{title}</h3>
      <p className="text-[13px] text-muted-foreground leading-relaxed max-w-sm mx-auto mb-6">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="t-mono text-[11px] tracking-wide px-5 py-2.5 rounded-sm bg-foreground text-background hover:bg-primary transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/* ── Not Found (404 Page) ────────────────────────────────────────── */

function NotFoundPage() {
  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <section className="py-28 px-6 text-center">
      <div className="max-w-[32rem] mx-auto">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-muted mb-6 text-primary">
          <FileQuestion className="w-6 h-6" />
        </div>
        <p className="t-mono text-[11px] tracking-[0.2em] uppercase text-primary mb-3">
          404 &middot; Page Not Found
        </p>
        <h1 className="t-serif text-3xl font-normal text-foreground mb-4">
          This page cannot be reached right now
        </h1>
        <p className="text-[14px] text-muted-foreground leading-relaxed mb-8">
          It may have been relocated, unlinked, or destroyed.
        </p>
        <div className="flex items-center justify-center gap-4">
          <Link
            to="/"
            className="t-mono text-[11px] tracking-wide px-6 py-3 rounded-sm bg-foreground text-background hover:bg-primary transition-colors"
          >
            Return to Index
          </Link>
          <Link
            to="/lore"
            className="t-mono text-[11px] tracking-wide px-6 py-3 rounded-sm border border-border text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
          >
            Read Lore
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ── Network/Server Error (503 Page) ───────────────────────────────── */

function NetworkErrorPage() {
  const [retrying, setRetrying] = useState(false);
  const navigate = useNavigate();

  useEffect(() => { window.scrollTo(0, 0); }, []);

  const handleRetry = () => {
    setRetrying(true);
    setTimeout(() => {
      setRetrying(false);
      navigate('/');
    }, 1200);
  };

  return (
    <section className="py-28 px-6 text-center">
      <div className="max-w-[32rem] mx-auto">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-destructive/10 mb-6 text-destructive">
          <WifiOff className="w-6 h-6" />
        </div>
        <p className="t-mono text-[11px] tracking-[0.2em] uppercase text-destructive mb-3">
          503 &middot; Algorand Node Unreachable
        </p>
        <h1 className="t-serif text-3xl font-normal text-foreground mb-4">
          Unable to reach Slambook Algorand node network.
        </h1>
        <p className="text-[14px] text-muted-foreground leading-relaxed mb-8">
          The Algorand indexer or validator nodes could not be reached. Please verify your connection or retry node handshake.
        </p>
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={handleRetry}
            disabled={retrying}
            className="t-mono text-[11px] tracking-wide px-6 py-3 rounded-sm bg-foreground text-background hover:bg-primary transition-colors flex items-center gap-2 cursor-pointer"
          >
            <RotateCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
            {retrying ? 'Re-establishing Link...' : 'Retry Connection'}
          </button>
          <Link
            to="/"
            className="t-mono text-[11px] tracking-wide px-6 py-3 rounded-sm border border-border text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
          >
            Return Home
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ── Home Page ────────────────────────────────────────────────────── */

function HomePage({ onOpenWalletModal }: { onOpenWalletModal: () => void }) {
  const { authenticated } = useSlambookAuth();

  return (
    <>
      <section className="relative pt-28 pb-32 px-6">
        <div className="max-w-[72rem] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-16 lg:gap-12">

          {/* Left — headline + CTA */}
          <div className="lg:col-span-7">
            <p className="t-mono text-[11px] tracking-[0.15em] uppercase text-primary mb-6 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              Scan Real Analog Books &middot; Algorand Pure Proof-of-Stake Provenance
            </p>

            <h1 className="t-serif text-[2.75rem] sm:text-[3.5rem] leading-[1.1] font-normal text-foreground mb-8">
              Get your books<br className="hidden sm:block" /> a real good <em className="not-italic text-primary">value.</em><br className="hidden sm:block" />
            </h1>

            <p className="text-[15px] leading-[1.75] text-muted-foreground max-w-[32rem] mb-10">
              Slambook archives physical books, personal annotations, and reader memory into high-density training data for AI models—rewarding human contributors through autonomous agent term sheets and instant Algorand X402 micro-settlements.
            </p>

            <div className="flex flex-wrap items-center gap-4">
              {authenticated ? (
                <Link
                  to="/dashboard"
                  className="t-mono text-[11px] tracking-wide px-6 py-3 rounded-sm bg-foreground text-background hover:bg-primary transition-colors flex items-center gap-2"
                >
                  <Wallet className="w-4 h-4" />
                  Go to Dashboard
                </Link>
              ) : (
                <button
                  onClick={onOpenWalletModal}
                  className="t-mono text-[11px] tracking-wide px-6 py-3 rounded-sm bg-foreground text-background hover:bg-primary transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
                >
                  <AlgorandIcon className="w-4 h-4" />
                  Connect Algorand Wallet
                </button>
              )}
              <a
                href="#how"
                className="t-mono text-[11px] tracking-wide px-6 py-3 rounded-sm border border-border text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
              >
                System Architecture
              </a>
            </div>

            {/* Wallet Badges Strip */}
            <div className="mt-8 pt-6 border-t border-border/60 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground font-mono">
              <span className="text-foreground/70">Supported Algorand Wallets:</span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors">
                  <PeraWalletIcon className="w-3.5 h-3.5" /> Pera
                </span>
                <span className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors">
                  <DeflyWalletIcon className="w-3.5 h-3.5" /> Defly
                </span>
                <span className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors">
                  <LuteWalletIcon className="w-3.5 h-3.5" /> Lute
                </span>
                <span className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors">
                  <InjectedWalletIcon className="w-3.5 h-3.5" /> Extensions
                </span>
              </div>
            </div>
          </div>

          {/* Right — atmospheric aside */}
          <div className="lg:col-span-5 flex flex-col justify-end">
            <div className="border-l-2 border-primary/20 pl-6 space-y-4">
              <p className="t-hand text-xl text-foreground/70 leading-relaxed">
                &ldquo;The pencil marks in the margin are the reader&rsquo;s half of the dialogue. Without them, the book is only half-read.&rdquo;
              </p>
              <div className="flex items-center gap-3 t-mono text-[10px] text-muted-foreground uppercase tracking-wide">
                <span className="w-6 h-px bg-primary/40" />
                <span>Physical Ingestion &middot; Multi-Agent Consensus &middot; Algorand Settlement</span>
              </div>
            </div>
          </div>
        </div>

        {/* Divider */}
        <div className="flex items-center mt-24 max-w-[72rem] mx-auto text-muted-foreground/40">
          <div className="flex-grow h-px bg-border" />
          <ArrowDown className="w-3.5 h-3.5 mx-4" />
          <div className="flex-grow h-px bg-border" />
        </div>
      </section>

      <section id="how" className="py-24 px-6 bg-card border-y border-border">
        <div className="max-w-[72rem] mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 md:gap-16 mb-24">
            <div>
              <div className="w-8 h-8 rounded bg-primary/10 flex items-center justify-center text-primary mb-4">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="t-serif text-lg font-medium text-foreground mb-2">1. Physical Artifact Ingestion</h3>
              <p className="text-[13px] leading-[1.7] text-muted-foreground">
                Preserve handwritten notes, marginalia, and rare editions that standard flatbed scanners erase. Contributors capture and submit rich contextual literary fragments.
              </p>
            </div>
            <div>
              <div className="w-8 h-8 rounded bg-primary/10 flex items-center justify-center text-primary mb-4">
                <Cpu className="w-5 h-5" />
              </div>
              <h3 className="t-serif text-lg font-medium text-foreground mb-2">2. Autonomous Agent Audit</h3>
              <p className="text-[13px] leading-[1.7] text-muted-foreground">
                Autonomous AI validator agents analyze submissions for informational density, historical provenance, and rarity—programmatically issuing consensus term sheets.
              </p>
            </div>
            <div>
              <div className="w-8 h-8 rounded bg-primary/10 flex items-center justify-center text-primary mb-4">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="t-serif text-lg font-medium text-foreground mb-2">3. Algorand Instant Settlement</h3>
              <p className="text-[13px] leading-[1.7] text-muted-foreground">
                Contributors retain non-custodial ownership of their data. The HTTP 402 Payment-Required protocol autonomously routes micro-settlements directly to their connected Algorand wallet with sub-4-second finality.
              </p>
            </div>
          </div>

          <div className="border-t border-border pt-16">
            <p className="t-mono text-[11px] tracking-[0.15em] uppercase text-muted-foreground mb-10">
              Algorand Protocol Architecture Pipeline
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-6">
              {[
                { n: '01', label: 'Ingestion', sub: 'Physical scan & annotation capture' },
                { n: '02', label: 'Identity', sub: 'Pera / Defly / Lute sovereign link' },
                { n: '03', label: 'Agent Audit', sub: 'Validator consensus & rarity score' },
                { n: '04', label: 'Term Sheet', sub: 'Ed25519 cryptographic lock' },
                { n: '05', label: 'X402 Stream', sub: 'Instant ALGO micro-settlement stream' },
              ].map((step, i) => (
                <div key={step.n} className="relative group">
                  <div className="flex items-baseline gap-2 mb-1.5">
                    <span className="t-mono text-[10px] text-primary font-semibold">{step.n}</span>
                    <span className="t-serif text-[15px] font-medium text-foreground">{step.label}</span>
                  </div>
                  <p className="text-[12px] text-muted-foreground">{step.sub}</p>
                  {i < 4 && (
                    <ArrowRight className="hidden sm:block absolute -right-3 top-1.5 w-3 h-3 text-border" />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

/* ── Lore Page ────────────────────────────────────────────────────── */

function LorePage() {
  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <section className="py-24 px-6">
      <div className="max-w-[38rem] mx-auto">
        <p className="t-mono text-[11px] tracking-[0.15em] uppercase text-primary mb-6">
          Backdrop & Philosophy
        </p>

        <h1 className="t-serif text-[2rem] sm:text-[2.5rem] font-normal text-foreground mb-10 leading-[1.2]">
          Preserving knowledge before the shredder
        </h1>

        <div className="space-y-6 text-[15px] leading-[1.8] text-muted-foreground">
          <p>
            In modern AI data pipelines, Project Slambook represents massive physical book ingestion—volumes are acquired, unbound, scanned at scale, and shredded to feed machine intelligence with high-density training data.
          </p>
          <p>
            Machine scanners capture the printed words, but routinely discard what makes physical books irreplaceable: handwritten marginalia in pencil, pressed flowers in chapter breaks, coffee stains from late-night epiphanies, and the reader&rsquo;s personal connection to the story.
          </p>
          <p>
            Slambook ensures that readers who preserved these volumes and added their own dialogue are recognized and compensated as co-creators—through open validator term sheets, sovereign Algorand wallets (Pera, Defly, Lute), and autonomous X402 micro-settlements in ALGO.
          </p>
        </div>

        <div className="mt-12 py-8 border-y border-border">
          <p className="t-hand text-2xl text-foreground leading-snug mb-3">
            &ldquo;Knowledge is not just printed ink; it is the conversation between reader and book across decades.&rdquo;
          </p>
          <p className="t-mono text-[11px] text-muted-foreground">
            Slambook Manifesto &middot; Powered by Algorand
          </p>
        </div>

        <div className="mt-10">
          <Link
            to="/"
            className="t-mono text-[11px] tracking-wide text-muted-foreground hover:text-foreground transition-colors underline underline-offset-4"
          >
            &larr; Back to home
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ── Auth Page (Algorand Multi-Wallet Connection) ─────────────────── */

function AuthPage() {
  const {
    connectWallet,
    isConnecting,
    authError,
    clearError,
    network,
    switchNetwork,
  } = useSlambookAuth();
  const [connectingType, setConnectingType] = useState<AlgorandWalletType | null>(null);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  const handleConnect = async (type: AlgorandWalletType) => {
    setConnectingType(type);
    try {
      await connectWallet(type);
    } finally {
      setConnectingType(null);
    }
  };

  return (
    <section className="py-24 px-6">
      <div className="max-w-[32rem] mx-auto">
        <p className="t-mono text-[11px] tracking-[0.15em] uppercase text-primary mb-4 flex items-center gap-2">
          <AlgorandIcon className="w-3.5 h-3.5 text-primary" />
          Algorand Sovereign Authentication
        </p>

        <h1 className="t-serif text-[1.75rem] font-normal text-foreground mb-2 leading-[1.2]">
          Connect Algorand Wallet
        </h1>
        <p className="text-[13px] text-muted-foreground mb-8 leading-relaxed">
          Log in with <strong>Pera</strong>, <strong>Defly</strong>, <strong>Lute</strong>, or browser extensions to access your Slambook archives. Pure non-custodial web3 login with zero tracking.
        </p>

        {authError && (
          <div className="mb-6 p-3.5 rounded-sm bg-destructive/10 border border-destructive/30 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
            <div className="flex-grow text-[12px] text-destructive leading-snug">
              <p className="font-semibold mb-1">Connection Error</p>
              <p>{authError}</p>
            </div>
            <button onClick={clearError} className="text-destructive hover:opacity-75 text-xs font-mono">
              &times;
            </button>
          </div>
        )}

        {/* Network Toggle Banner */}
        <div className="mb-6 p-3 rounded-md bg-card border border-border flex items-center justify-between text-xs">
          <span className="text-muted-foreground font-mono flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-primary" /> Active Algorand Network:
          </span>
          <div className="flex gap-1.5 font-mono text-[11px]">
            <button
              onClick={() => switchNetwork('mainnet')}
              className={`px-3 py-1 rounded transition-colors ${
                network === 'mainnet'
                  ? 'bg-primary text-primary-foreground font-semibold'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              Mainnet
            </button>
            <button
              onClick={() => switchNetwork('testnet')}
              className={`px-3 py-1 rounded transition-colors ${
                network === 'testnet'
                  ? 'bg-primary text-primary-foreground font-semibold'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              Testnet
            </button>
          </div>
        </div>

        {/* Wallet Selection Cards */}
        <div className="space-y-3">
          {SUPPORTED_WALLETS.map((w) => (
            <button
              key={w.id}
              onClick={() => handleConnect(w.id)}
              disabled={isConnecting}
              className="w-full p-4 rounded-md border border-border bg-card hover:border-primary hover:bg-primary/5 transition-all text-left flex items-center justify-between group disabled:opacity-60 cursor-pointer shadow-xs"
            >
              <div className="flex items-center gap-4">
                <WalletIconPicker type={w.id} className="w-8 h-8 shrink-0" />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="t-serif text-base font-medium text-foreground group-hover:text-primary transition-colors">
                      {w.name}
                    </h3>
                    <span className="t-mono text-[9px] px-2 py-0.5 rounded bg-muted text-muted-foreground font-medium uppercase">
                      {w.badge}
                    </span>
                  </div>
                  <p className="text-[12px] text-muted-foreground mt-0.5">
                    {w.description}
                  </p>
                </div>
              </div>
              <div className="shrink-0 pl-3">
                {isConnecting && connectingType === w.id ? (
                  <RefreshCw className="w-5 h-5 animate-spin text-primary" />
                ) : (
                  <span className="t-mono text-[11px] text-primary group-hover:translate-x-1 transition-transform inline-flex items-center gap-1 font-semibold">
                    Connect &rarr;
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Security Summary */}
        <div className="mt-8 p-4 rounded-sm border border-border bg-card/60 space-y-3 text-[11px] text-muted-foreground">
          <div className="flex items-center justify-between pb-2 border-b border-border/60">
            <div className="flex items-center gap-2 text-foreground font-mono font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-primary" />
              Cryptographic Guarantees
            </div>
            <span className="text-[10px] text-primary font-mono font-semibold bg-primary/10 px-2 py-0.5 rounded">
              Ed25519 Pure Sovereign
            </span>
          </div>

          <ul className="space-y-1.5 list-disc list-inside leading-relaxed">
            <li>58-character Base32 Algorand public address</li>
            <li>Instant finality on Pure Proof-of-Stake consensus</li>
            <li>Zero private key exposure; pure client-side signatures</li>
          </ul>
        </div>

        <div className="mt-8 text-center">
          <Link
            to="/lore"
            className="text-[12px] text-muted-foreground hover:text-foreground transition-colors underline underline-offset-4"
          >
            Learn more about Slambook Architecture &rarr;
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ── Dashboard Page ───────────────────────────────────────────────── */

function DashboardPage({ onOpenWalletModal }: { onOpenWalletModal: () => void }) {
  const {
    walletAddress,
    walletType,
    balance,
    network,
    networkName,
    switchNetwork,
    signAuthMessage,
    contributions,
    submitWithImage,
    retryContribution,
    advanceContribution,
    enableUsdcRewards,
    authError,
    clearError,
    refreshBalance,
  } = useSlambookAuth();

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'pages' | 'marginalia' | 'memory'>('all');
  const [tokenStatus, setTokenStatus] = useState<string | null>(null);
  const [signedChallenge, setSignedChallenge] = useState<{ address: string; message: string; signature: string } | null>(null);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedSig, setCopiedSig] = useState(false);
  const [isSigning, setIsSigning] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<{ id: string; action: string } | null>(null);
  const [usdcStatus, setUsdcStatus] = useState<'idle' | 'busy' | 'ok'>('idle');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handlePipelineAction = async (id: string, action: 'settle') => {
    setBusyAction({ id, action });
    try {
      await advanceContribution(id, action);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetry = async (id: string) => {
    setBusyAction({ id, action: 'retry' });
    try {
      await retryContribution(id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleEnableUsdc = async () => {
    setUsdcStatus('busy');
    const ok = await enableUsdcRewards();
    setUsdcStatus(ok ? 'ok' : 'idle');
  };

  const totalTokens = contributions.reduce((sum, c) => sum + c.tokensEarned, 0);
  const settled = contributions.filter(c => c.status === 'X402 Settled').length;

  const filteredContributions = contributions.filter(c => {
    const matchesType = filterType === 'all' || c.type === filterType;
    const matchesSearch = !search.trim() ||
      c.title.toLowerCase().includes(search.toLowerCase()) ||
      c.author.toLowerCase().includes(search.toLowerCase()) ||
      c.annotation.toLowerCase().includes(search.toLowerCase());
    return matchesType && matchesSearch;
  });

  const handleSignChallenge = async () => {
    setIsSigning(true);
    setTokenStatus(null);
    try {
      const result = await signAuthMessage();
      if (result) {
        setSignedChallenge(result);
        const encodedToken = btoa(JSON.stringify(result));
        setTokenStatus(`Bearer ${encodedToken}`);
      }
    } finally {
      setIsSigning(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refreshBalance();
    setTimeout(() => setIsRefreshing(false), 600);
  };

  const copyToClipboard = (text: string, type: 'address' | 'sig') => {
    navigator.clipboard.writeText(text);
    if (type === 'address') {
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2000);
    } else {
      setCopiedSig(true);
      setTimeout(() => setCopiedSig(false), 2000);
    }
  };

  const currentNetworkConfig = ALGORAND_NETWORKS[network] || ALGORAND_NETWORKS.mainnet;
  const explorerAddressUrl = `${currentNetworkConfig.explorerUrl}/address/${walletAddress}`;

  return (
    <section className="py-16 px-6">
      <div className="max-w-[72rem] mx-auto">

        {/* Dashboard Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-12 pb-8 border-b border-border">
          <div>
            <p className="t-mono text-[11px] tracking-[0.15em] uppercase text-primary mb-2 flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 text-primary" />
              Connected via {walletType ? walletType.toUpperCase() : 'Algorand'} Wallet
            </p>
            <h1 className="t-serif text-[1.75rem] font-normal text-foreground flex items-center gap-3">
              <AlgorandIcon className="w-6 h-6 text-primary" />
              <span className="t-mono text-xl sm:text-2xl font-semibold">
                {walletAddress ? `${walletAddress.slice(0, 8)}...${walletAddress.slice(-6)}` : 'Connected'}
              </span>
            </h1>
          </div>
          <div className="flex gap-8">
            <div>
              <p className="t-mono text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Contributions</p>
              <p className="t-serif text-2xl text-foreground">{contributions.length}</p>
            </div>
            <div>
              <p className="t-mono text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Tokens Earned</p>
              <p className="t-serif text-2xl text-primary">{totalTokens}</p>
            </div>
            <div>
              <p className="t-mono text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Settled</p>
              <p className="t-serif text-2xl text-foreground">{settled}</p>
            </div>
          </div>
        </div>

        {/* Auth / Pipeline Error Banner */}
        {authError && (
          <div className="mb-6 flex items-center justify-between gap-4 border border-red-500/30 bg-red-500/5 rounded-sm px-4 py-3">
            <p className="t-mono text-[11px] text-red-500">{authError}</p>
            <button onClick={clearError} className="t-mono text-[10px] uppercase text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {/* X402 USDC Rewards Enablement */}
        {usdcStatus !== 'ok' && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-primary/30 bg-primary/5 rounded-sm px-4 py-3">
            <p className="t-mono text-[11px] text-muted-foreground">
              One-time step: opt your wallet into testnet USDC so "Claim via X402" settles on-chain and appears on the facilitator dashboard.
            </p>
            <button
              onClick={handleEnableUsdc}
              disabled={usdcStatus === 'busy'}
              className="t-mono text-[10px] uppercase tracking-wide px-3 py-2 rounded-sm border border-primary/40 bg-primary/5 text-primary hover:bg-primary/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              {usdcStatus === 'busy' ? 'Waiting for wallet…' : 'Enable USDC Rewards'}
            </button>
          </div>
        )}

        {/* Algorand Identity & Wallet Card */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-12">

          {/* Identity & Address Card */}
          <div className="border border-border rounded-sm bg-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="t-serif text-base font-medium text-foreground flex items-center gap-2">
                <WalletIconPicker type={walletType} className="w-4 h-4 text-primary" />
                Algorand Sovereign Account
              </h3>
              <div className="flex items-center gap-2">
                <span className="t-mono text-[10px] px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold uppercase">
                  {walletType || 'Algorand'}
                </span>
                <button
                  onClick={onOpenWalletModal}
                  className="t-mono text-[10px] px-2 py-0.5 rounded border border-border hover:border-primary text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  Switch
                </button>
              </div>
            </div>

            <div className="space-y-3 text-[13px]">
              <div className="flex justify-between items-center py-1.5 border-b border-border/50">
                <span className="t-mono text-[11px] text-muted-foreground">58-Char Address:</span>
                <div className="flex items-center gap-1.5">
                  <span className="t-mono text-[12px] text-foreground font-semibold" title={walletAddress || ''}>
                    {walletAddress ? `${walletAddress.slice(0, 8)}...${walletAddress.slice(-6)}` : 'N/A'}
                  </span>
                  {walletAddress && (
                    <>
                      <button
                        onClick={() => copyToClipboard(walletAddress, 'address')}
                        className="text-muted-foreground hover:text-foreground transition-colors p-1 cursor-pointer"
                        title="Copy Algorand Address"
                      >
                        {copiedAddress ? <CheckCircle className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <a
                        href={explorerAddressUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-muted-foreground hover:text-foreground transition-colors p-1"
                        title="View on Algorand Explorer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/50">
                <span className="t-mono text-[11px] text-muted-foreground">ALGO Balance:</span>
                <div className="flex items-center gap-2">
                  <span className="t-mono text-[12px] text-primary font-semibold">
                    {balance !== null ? `${balance} ALGO` : 'Fetching...'}
                  </span>
                  <button
                    onClick={handleRefresh}
                    className="text-muted-foreground hover:text-primary transition-colors p-1 cursor-pointer"
                    title="Refresh Balance from Node"
                  >
                    <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <span className="t-mono text-[11px] text-muted-foreground">Sovereign Custody:</span>
                <span className="t-mono text-[11px] text-foreground">
                  Ed25519 Non-Custodial
                </span>
              </div>
            </div>
          </div>

          {/* Network & Node Card */}
          <div className="border border-border rounded-sm bg-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="t-serif text-base font-medium text-foreground flex items-center gap-2">
                <AlgorandIcon className="w-4 h-4 text-primary" />
                Network &amp; Node Status
              </h3>
              <span className={`t-mono text-[10px] px-2 py-0.5 rounded font-semibold uppercase ${
                network === 'mainnet' ? 'bg-primary/10 text-primary' : 'bg-amber-500/10 text-amber-600'
              }`}>
                {networkName}
              </span>
            </div>

            <div className="space-y-3 text-[13px]">
              <div className="flex justify-between items-center py-1.5 border-b border-border/50">
                <span className="t-mono text-[11px] text-muted-foreground">Genesis ID:</span>
                <span className="t-mono text-[12px] text-foreground font-semibold">
                  {currentNetworkConfig.genesisId}
                </span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/50">
                <span className="t-mono text-[11px] text-muted-foreground">Algod Node:</span>
                <span className="t-mono text-[11px] text-foreground truncate max-w-[14rem]" title={currentNetworkConfig.algodUrl}>
                  {currentNetworkConfig.algodUrl.replace('https://', '')}
                </span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <span className="t-mono text-[11px] text-muted-foreground">Network Switcher:</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => switchNetwork('mainnet')}
                    className={`t-mono text-[10px] px-2.5 py-1 rounded-sm border transition-colors cursor-pointer ${
                      network === 'mainnet'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-muted text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    Mainnet
                  </button>
                  <button
                    onClick={() => switchNetwork('testnet')}
                    className={`t-mono text-[10px] px-2.5 py-1 rounded-sm border transition-colors cursor-pointer ${
                      network === 'testnet'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-muted text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    Testnet
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Backend API Token & Cryptographic Verification Section */}
        <div className="mb-12 border border-border rounded-sm bg-card/60 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-3">
            <div>
              <h3 className="t-serif text-base font-medium text-foreground flex items-center gap-2">
                <Code className="w-4 h-4 text-primary" />
                Backend Agent Verification (Algorand Ed25519 Signature)
              </h3>
              <p className="text-[12px] text-muted-foreground mt-1">
                Sign a cryptographic authentication challenge with your Algorand wallet to obtain a verified Bearer token for protected backend endpoints.
              </p>
            </div>
            <button
              onClick={handleSignChallenge}
              disabled={isSigning}
              className="t-mono text-[11px] tracking-wide px-4 py-2 rounded-sm bg-foreground text-background hover:bg-primary transition-colors shrink-0 flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isSigning ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Awaiting Wallet Signature...
                </>
              ) : (
                'Sign Auth Challenge'
              )}
            </button>
          </div>

          {signedChallenge && (
            <div className="mt-4 p-4 rounded bg-background border border-border space-y-2 text-[11px]">
              <div className="flex justify-between items-center text-primary font-mono font-medium pb-2 border-b border-border">
                <span>Cryptographic Ed25519 Signature Verified</span>
                <button
                  onClick={() => tokenStatus && copyToClipboard(tokenStatus, 'sig')}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {copiedSig ? <Check className="w-3 h-3 text-primary" /> : <Copy className="w-3 h-3" />}
                  Copy Header Token
                </button>
              </div>
              <p className="t-mono text-muted-foreground break-all">
                <strong>Authorization Header:</strong> {tokenStatus}
              </p>
              <p className="t-mono text-muted-foreground/80 break-all">
                <strong>Signature (Base64):</strong> {signedChallenge.signature}
              </p>
            </div>
          )}
        </div>

        {/* New Submission Form — now image-based with Groq OCR + Slambook scoring */}
        <SubmissionForm submitWithImage={submitWithImage} />

        {/* Contributions List Header & Controls */}
        <div className="mt-16">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <p className="t-mono text-[11px] tracking-[0.15em] uppercase text-muted-foreground">
              Your Algorand Contributions ({filteredContributions.length})
            </p>

            {contributions.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                {/* Search input */}
                <div className="relative min-w-[14rem]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search by title, author..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 rounded-sm bg-background border border-border text-[12px] text-foreground focus:outline-none focus:border-primary transition-colors"
                  />
                </div>

                {/* Category Pills */}
                <div className="flex items-center gap-1 t-mono text-[10px]">
                  {(['all', 'pages', 'marginalia', 'memory'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setFilterType(t)}
                      className={`px-2.5 py-1 rounded-sm uppercase tracking-wide transition-colors cursor-pointer ${
                        filterType === t
                          ? 'bg-primary text-primary-foreground font-semibold'
                          : 'bg-muted text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* List or Empty State */}
          {contributions.length === 0 ? (
            <EmptyState
              title="No contributions yet"
              description="Your archive collection is empty for this Algorand address. Fill out the submission form above to contribute your first scan."
              icon={Inbox}
            />
          ) : filteredContributions.length === 0 ? (
            <EmptyState
              title="No matching fragments"
              description={`No contributions found matching "${search || filterType}". Try broadening your search filter.`}
              actionLabel="Clear Filter"
              onAction={() => { setSearch(''); setFilterType('all'); }}
              icon={Search}
            />
          ) : (
            <div className="space-y-4">
              {filteredContributions.map((c) => (
                <div key={c.id} className="border border-border rounded-sm bg-card p-5 hover:border-primary/40 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex-grow min-w-0">
                    <div className="flex items-baseline gap-2 mb-1">
                      <span className="t-mono text-[10px] text-muted-foreground">{c.id}</span>
                      <span className="t-mono text-[10px] text-primary font-semibold uppercase">{c.type}</span>
                    </div>
                    <h3 className="t-serif text-[15px] font-medium text-foreground truncate">{c.title}</h3>
                    <p className="t-mono text-[11px] text-muted-foreground">{c.author}</p>
                    {c.annotation && (
                      <p className="t-hand text-[15px] text-foreground/70 mt-2 truncate">&ldquo;{c.annotation}&rdquo;</p>
                    )}
                  </div>
                  <div className="flex items-center gap-6 shrink-0">
                    <div className="text-right">
                      <p className="t-mono text-[10px] text-muted-foreground">Rarity</p>
                      <p className="t-mono text-[13px] text-foreground font-semibold">{c.rarityScore}/100</p>
                    </div>
                    <div className="text-right">
                      <p className="t-mono text-[10px] text-muted-foreground">Tokens</p>
                      <p className="t-mono text-[13px] text-primary font-semibold">{c.tokensEarned}</p>
                    </div>
                    <div className="text-right min-w-[5.5rem]">
                      <span className={`t-mono text-[10px] px-2 py-1 rounded-sm border ${
                        c.status === 'X402 Settled'
                          ? 'text-primary border-primary/30 bg-primary/5'
                          : c.status === 'Approved'
                            ? 'text-emerald-500 border-emerald-500/30 bg-emerald-500/5'
                            : c.status === 'Validated' || c.status === 'Term Sheet Issued'
                              ? 'text-foreground border-border bg-muted'
                              : 'text-muted-foreground border-border bg-transparent'
                      }`}>
                        {c.status}
                      </span>
                      {c.rarityScore > 0 && (
                        <p className="t-mono text-[9px] text-muted-foreground mt-1">
                          {c.status === 'Term Sheet Issued'
                            ? `Term sheet: ${c.tokensEarned} tokens`
                            : c.status === 'Approved'
                              ? `Approved · ${c.tokensEarned} tokens`
                              : ''}
                        </p>
                      )}
                    </div>
                    {(() => {
                      if (c.pendingSync) {
                        const isBusy = busyAction?.id === c.id;
                        return (
                          <div className="flex flex-col items-end gap-1">
                            <span className="t-mono text-[10px] px-2 py-1 rounded-sm border border-red-500/40 bg-red-500/5 text-red-500">
                              NOT SUBMITTED
                            </span>
                            <button
                              onClick={() => handleRetry(c.id)}
                              disabled={busyAction !== null}
                              className="t-mono text-[9px] uppercase tracking-wide px-2 py-1 rounded-sm border border-border text-muted-foreground hover:text-foreground hover:border-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {isBusy ? 'Retrying…' : 'Retry Submission'}
                            </button>
                          </div>
                        );
                      }
                      const nextAction =
                        c.status === 'Approved' ? { action: 'settle' as const, label: 'Claim via X402', busy: 'Settling…' }
                        : null;
                      if (!nextAction) return null;
                      const isBusy = busyAction?.id === c.id;
                      return (
                        <button
                          onClick={() => handlePipelineAction(c.id, nextAction.action)}
                          disabled={busyAction !== null}
                          className="t-mono text-[10px] uppercase tracking-wide px-3 py-2 rounded-sm border border-primary/40 bg-primary/5 text-primary hover:bg-primary/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isBusy ? nextAction.busy : nextAction.label}
                        </button>
                      );
                      })()}
                    </div>
                  </div>
                  {c.status === 'X402 Settled' && c.settlementX402TxId && (
                    <div className="mt-3 pt-3 border-t border-border/50 flex flex-wrap items-center gap-2">
                      <span className="t-mono text-[10px] text-primary">X402:</span>
                      <a
                        href={`https://lora.algokit.io/testnet/transaction/${c.settlementX402TxId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="t-mono text-[11px] text-primary hover:underline break-all"
                        title={c.settlementX402TxId}
                      >
                        {c.settlementX402TxId.slice(0, 8)}…{c.settlementX402TxId.slice(-8)}
                      </a>
                      <button
                        onClick={() => navigator.clipboard.writeText(c.settlementX402TxId!)}
                        className="t-mono text-[9px] px-1.5 py-0.5 rounded border border-border text-muted-foreground hover:text-foreground hover:border-primary transition-colors cursor-pointer"
                      >
                        Copy
                      </button>
                      <a
                        href="https://facilitator.goplausible.xyz/dashboard/transactions"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="t-mono text-[9px] uppercase tracking-wide px-2 py-1 rounded-sm bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        Facilitator ↗
                      </a>
                    </div>
                  )}
                  {c.status === 'X402 Settled' && c.settlementTxId && (
                    <div className="mt-3 pt-3 border-t border-border/50 flex flex-wrap items-center gap-2">
                      <span className="t-mono text-[10px] text-muted-foreground">Tx:</span>
                      <a
                        href={`https://lora.algokit.io/testnet/transaction/${c.settlementTxId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="t-mono text-[11px] text-primary hover:underline break-all"
                        title={c.settlementTxId}
                      >
                        {c.settlementTxId.slice(0, 8)}…{c.settlementTxId.slice(-8)}
                      </a>
                      <button
                        onClick={() => navigator.clipboard.writeText(c.settlementTxId!)}
                        className="t-mono text-[9px] px-1.5 py-0.5 rounded border border-border text-muted-foreground hover:text-foreground hover:border-primary transition-colors cursor-pointer"
                      >
                        Copy
                      </button>
                      <a
                        href={`https://lora.algokit.io/testnet/transaction/${c.settlementTxId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="t-mono text-[9px] uppercase tracking-wide px-2 py-1 rounded-sm bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        Lora ↗
                      </a>
                      <a
                        href={`https://app.dappflow.org/explorer/transaction/${c.settlementTxId}?network=testnet`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="t-mono text-[9px] uppercase tracking-wide px-2 py-1 rounded-sm border border-border text-muted-foreground hover:text-foreground transition-colors"
                      >
                        Dappflow ↗
                      </a>
                      {c.settlementAmountAlgo && (
                        <span className="t-mono text-[10px] text-muted-foreground ml-auto">
                          {c.settlementAmountAlgo} ALGO
                        </span>
                      )}
                    </div>
                  )}
                  {c.status === 'X402 Settled' && (
                    <>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="t-mono text-[10px] text-muted-foreground">Resource:</span>
                        <code className="t-mono text-[11px] text-foreground bg-muted px-1.5 py-0.5 rounded-sm break-all">
                          /api/x402/contributions/{c.id}
                        </code>
                        <button
                          onClick={() => navigator.clipboard.writeText(`${window.location.origin}/api/x402/contributions/${c.id}`)}
                          className="t-mono text-[9px] px-1.5 py-0.5 rounded border border-border text-muted-foreground hover:text-foreground hover:border-primary transition-colors cursor-pointer"
                        >
                          Copy URL
                        </button>
                        <a
                          href={`/api/x402/contributions/${c.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="t-mono text-[9px] uppercase tracking-wide px-2 py-1 rounded-sm border border-primary/30 text-primary hover:bg-primary/10 transition-colors"
                        >
                          Open ↗
                        </a>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="t-mono text-[10px] text-muted-foreground">Facilitator:</span>
                        <code className="t-mono text-[11px] text-foreground bg-muted px-1.5 py-0.5 rounded-sm break-all">
                          /api/paid/{c.id}
                        </code>
                        <span className="t-mono text-[9px] text-muted-foreground">(USDC via goplausible — shows in facilitator history)</span>
                        <button
                          onClick={() => navigator.clipboard.writeText(`${window.location.origin}/api/paid/${c.id}`)}
                          className="t-mono text-[9px] px-1.5 py-0.5 rounded border border-border text-muted-foreground hover:text-foreground hover:border-primary transition-colors cursor-pointer"
                        >
                          Copy URL
                        </button>
                        <a
                          href={`/api/paid/${c.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="t-mono text-[9px] uppercase tracking-wide px-2 py-1 rounded-sm border border-primary/30 text-primary hover:bg-primary/10 transition-colors"
                        >
                          Open ↗
                        </a>
                      </div>
                    </>
                  )}
                </div>
                ))}
             </div>
           )}
        </div>
      </div>
    </section>
  );
}

/* ── Submission Form (inside Dashboard) ──────────────────────────── */

function SubmissionForm({ submitWithImage }: { submitWithImage: (data: { title: string; author: string; type: 'pages' | 'marginalia' | 'memory'; imageFile: File }) => Promise<{ ok: boolean; scoring?: any; ocr?: any }> }) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [type, setType] = useState<'pages' | 'marginalia' | 'memory'>('marginalia');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ scoring: any; ocr: any } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setImageFile(f);
    setResult(null);
    setSubmitError(null);
    if (f) {
      const url = URL.createObjectURL(f);
      setPreviewUrl(url);
    } else {
      setPreviewUrl(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim() || !imageFile) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setResult(null);
    const res = await submitWithImage({
      title: title.trim(),
      author: author.trim(),
      type,
      imageFile,
    });
    setIsSubmitting(false);
    if (res.ok) {
      setResult({ scoring: res.scoring, ocr: res.ocr });
      setTitle('');
      setAuthor('');
      setImageFile(null);
      setPreviewUrl(null);
      // reset file input
      const el = document.getElementById('annotation-image-input') as HTMLInputElement | null;
      if (el) el.value = '';
    } else {
      setSubmitError('Submission failed — see the banner above. Check that the image is clear and try again.');
    }
  };

  const typeBtn = (value: typeof type, label: string) => (
    <button
      type="button"
      onClick={() => setType(value)}
      className={`py-2 px-4 rounded-sm t-mono text-[11px] tracking-wide border transition-colors cursor-pointer ${
        type === value
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-transparent text-muted-foreground border-border hover:text-foreground hover:border-foreground/30'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div>
      <p className="t-mono text-[11px] tracking-[0.15em] uppercase text-muted-foreground mb-6">
        New Preservation Submission (Algorand Provenance Lock)
      </p>

      <form onSubmit={handleSubmit} className="border border-border rounded-sm bg-card p-6 space-y-4">
        <div className="flex gap-2">
          {typeBtn('pages', 'Pages')}
          {typeBtn('marginalia', 'Marginalia')}
          {typeBtn('memory', 'Memory')}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block t-mono text-[10px] uppercase tracking-wide text-muted-foreground mb-1.5">Book Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2.5 rounded-sm bg-background border border-border text-[14px] text-foreground focus:outline-none focus:border-primary transition-colors"
              placeholder="e.g. The Left Hand of Darkness"
              required
            />
          </div>
          <div>
            <label className="block t-mono text-[10px] uppercase tracking-wide text-muted-foreground mb-1.5">Author</label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              className="w-full px-3 py-2.5 rounded-sm bg-background border border-border text-[14px] text-foreground focus:outline-none focus:border-primary transition-colors"
              placeholder="e.g. Ursula K. Le Guin"
              required
            />
          </div>
        </div>

        <div>
          <label className="block t-mono text-[10px] uppercase tracking-wide text-muted-foreground mb-1.5">
            Annotation Photo (upload your marginalia)
          </label>
          <input
            id="annotation-image-input"
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="w-full t-mono text-[12px] text-muted-foreground file:mr-3 file:py-2 file:px-4 file:rounded-sm file:border file:border-border file:bg-muted file:text-foreground hover:file:bg-primary hover:file:text-primary-foreground file:transition-colors cursor-pointer"
            required
          />
          {previewUrl && (
            <div className="mt-3">
              <img src={previewUrl} alt="Annotation preview" className="max-h-64 rounded-sm border border-border object-contain" />
            </div>
          )}
          <p className="t-mono text-[10px] text-muted-foreground mt-1.5">Take a clear, close crop of the handwritten note. Groq will OCR it and the Slambook agent will score its human connection.</p>
        </div>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={isSubmitting || !imageFile}
            className="t-mono text-[11px] tracking-wide px-6 py-3 rounded-sm bg-foreground text-background hover:bg-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isSubmitting ? <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Scanning & Scoring…</> : 'Scan & Submit to Algorand Validator'}
          </button>
          {submitError && (
            <span className="t-mono text-[11px] text-red-500">{submitError}</span>
          )}
        </div>

        {result && (
          <div className="mt-4 border border-primary/20 bg-primary/5 rounded-sm p-4 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="t-mono text-[11px] uppercase tracking-wide text-primary font-semibold">Scanned Annotation</span>
              <span className="t-mono text-[11px] text-foreground font-bold">Score {result.scoring.overall}/100</span>
            </div>
            <p className="t-hand text-[16px] text-foreground/80">&ldquo;{result.ocr.annotation_text}&rdquo;</p>
            {result.ocr.book_passage && (
              <p className="t-mono text-[11px] text-muted-foreground">Passage: {result.ocr.book_passage}</p>
            )}
            <div className="grid grid-cols-2 gap-2 t-mono text-[11px]">
              <div>Emotional: <strong>{result.scoring.emotionalPresence.score}/10</strong> — {result.scoring.emotionalPresence.justification}</div>
              <div>Specificity: <strong>{result.scoring.specificity.score}/10</strong> — {result.scoring.specificity.justification}</div>
              <div>Dialogue: <strong>{result.scoring.dialogue.score}/10</strong> — {result.scoring.dialogue.justification}</div>
              <div>Temporal: <strong>{result.scoring.temporalDepth.score}/10</strong> — {result.scoring.temporalDepth.justification}</div>
            </div>
            <p className="t-mono text-[12px] text-foreground font-medium">“{result.scoring.verdict}”</p>
            <p className="t-mono text-[10px] text-muted-foreground">Tokens earned: {Math.floor(result.scoring.overall * (type === 'marginalia' ? 1.45 : type === 'memory' ? 1.2 : 1.0))} · Contribution is now pending admin review.</p>
          </div>
        )}
      </form>
    </div>
  );
}

export default App;
