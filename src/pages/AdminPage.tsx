import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, LogOut, RefreshCw, ShieldCheck, FileText, CheckCircle2 } from 'lucide-react';

interface AdminContribution {
  id: string;
  walletAddress: string;
  title: string;
  author: string;
  type: 'pages' | 'marginalia' | 'memory';
  annotation: string;
  rarityScore: number;
  status: string;
  tokensEarned: number;
  submittedAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  Pending: 'text-amber-500 border-amber-500/30 bg-amber-500/5',
  Validated: 'text-foreground border-border bg-muted',
  'Term Sheet Issued': 'text-blue-400 border-blue-400/30 bg-blue-400/5',
  Approved: 'text-emerald-500 border-emerald-500/30 bg-emerald-500/5',
  'X402 Settled': 'text-primary border-primary/30 bg-primary/5',
};

/** Parses a JSON response safely, falling back to a descriptive network error. */
async function safeJson(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) {
    throw new Error(
      res.status === 504 || res.status === 500
        ? 'Backend unreachable. Is the API server running? (npm run server)'
        : `Request failed (${res.status})`
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Unexpected response from server (${res.status})`);
  }
}

export default function AdminPage() {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem('slambook_admin_token'));
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [contributions, setContributions] = useState<AdminContribution[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await safeJson(res);
      if (!res.ok || !data?.token) {
        throw new Error(data?.error || 'Login failed.');
      }
      sessionStorage.setItem('slambook_admin_token', data.token);
      setToken(data.token);
      setPassword('');
    } catch (err: any) {
      setLoginError(err?.message || 'Login failed.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const logout = () => {
    sessionStorage.removeItem('slambook_admin_token');
    setToken(null);
    setContributions([]);
  };

  const loadContributions = useCallback(async (authToken: string) => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/contributions', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        logout();
        return;
      }
      const data = await res.json();
      if (data?.success) setContributions(data.contributions);
    } catch {
      // keep stale list on network error
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) loadContributions(token);
  }, [token, loadContributions]);

  useEffect(() => {
    if (!token) return;
    // Auto-poll so newly submitted contributions appear without manual refresh
    const interval = setInterval(() => {
      if (!busyId) loadContributions(token);
    }, 10000);
    return () => clearInterval(interval);
  }, [token, busyId, loadContributions]);

  const runAction = async (id: string, action: 'score' | 'term-sheet' | 'approve', body?: object) => {
    if (!token) return;
    setBusyId(id);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/contributions/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body ?? {}),
      });
      const data = await safeJson(res);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Action '${action}' failed.`);
      }
      await loadContributions(token);
    } catch (err: any) {
      setActionError(err?.message || `Action '${action}' failed.`);
    } finally {
      setBusyId(null);
    }
  };

  /* ── Login gate ─────────────────────────────────────────────── */
  if (!token) {
    return (
      <section className="max-w-md mx-auto px-6 py-24">
        <div className="border border-border rounded-sm bg-card p-8 space-y-6">
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-primary" />
            <h1 className="t-serif text-xl text-foreground">Slambook Admin</h1>
          </div>
          <p className="t-mono text-[11px] text-muted-foreground">
            Restricted review console. Sign in with the administrator password.
          </p>
          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Admin password"
              autoFocus
              className="w-full px-3 py-2 rounded-sm bg-background border border-border text-[13px] text-foreground focus:outline-none focus:border-primary transition-colors"
            />
            {loginError && <p className="t-mono text-[11px] text-red-500">{loginError}</p>}
            <button
              type="submit"
              disabled={isLoggingIn || !password}
              className="w-full t-mono text-[11px] uppercase tracking-wide py-2.5 rounded-sm bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              {isLoggingIn ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
          <Link to="/" className="t-mono text-[10px] text-muted-foreground hover:text-foreground transition-colors block text-center">
            &larr; Back to Slambook
          </Link>
        </div>
      </section>
    );
  }

  /* ── Review console ─────────────────────────────────────────── */
  const pendingCount = contributions.filter((c) => c.status === 'Pending').length;

  return (
    <section className="max-w-7xl mx-auto px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="t-serif text-2xl text-foreground flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-primary" />
            Contribution Review Queue
          </h1>
          <p className="t-mono text-[11px] text-muted-foreground mt-1">
            {contributions.length} total &middot; {pendingCount} awaiting review
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => token && loadContributions(token)}
            disabled={isLoading}
            className="t-mono text-[10px] uppercase tracking-wide px-3 py-2 rounded-sm border border-border text-muted-foreground hover:text-foreground hover:border-primary transition-colors cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={logout}
            className="t-mono text-[10px] uppercase tracking-wide px-3 py-2 rounded-sm border border-border text-muted-foreground hover:text-red-500 hover:border-red-500/40 transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <LogOut className="w-3 h-3" />
            Sign Out
          </button>
        </div>
      </div>

      {actionError && (
        <div className="mb-6 border border-red-500/30 bg-red-500/5 rounded-sm px-4 py-3">
          <p className="t-mono text-[11px] text-red-500">{actionError}</p>
        </div>
      )}

      {isLoading && contributions.length === 0 ? (
        <p className="t-mono text-[11px] text-muted-foreground">Loading queue…</p>
      ) : contributions.length === 0 ? (
        <div className="border border-border rounded-sm bg-card p-10 text-center">
          <p className="t-serif text-muted-foreground">No contributions submitted yet.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {contributions.map((c) => {
            const isBusy = busyId === c.id;
            return (
              <div key={c.id} className="border border-border rounded-sm bg-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 mb-1">
                      <span className="t-mono text-[10px] text-muted-foreground">{c.id}</span>
                      <span className="t-mono text-[10px] text-primary font-semibold uppercase">{c.type}</span>
                      <span
                        className={`t-mono text-[10px] px-2 py-0.5 rounded-sm border ${STATUS_STYLES[c.status] || 'text-muted-foreground border-border'}`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <h3 className="t-serif text-[15px] font-medium text-foreground">{c.title}</h3>
                    <p className="t-mono text-[11px] text-muted-foreground">{c.author}</p>
                    <p className="t-mono text-[10px] text-muted-foreground mt-1 truncate" title={c.walletAddress}>
                      {c.walletAddress.slice(0, 10)}…{c.walletAddress.slice(-6)} &middot;{' '}
                      {new Date(c.submittedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="t-mono text-[10px] text-muted-foreground">Score</p>
                    <p className="t-mono text-[15px] text-foreground font-semibold">{c.rarityScore}/100</p>
                    <p className="t-mono text-[10px] text-primary mt-1">{c.tokensEarned} tokens</p>
                  </div>
                </div>

                {c.annotation && (
                  <p className="t-hand text-[15px] text-foreground/70 border-l-2 border-border pl-3">
                    &ldquo;{c.annotation}&rdquo;
                  </p>
                )}

                {/* Pipeline actions */}
                <div className="flex flex-wrap items-end gap-3 pt-1 border-t border-border/50 pt-3">
                  {c.status === 'Pending' && (
                    <>
                      <div>
                        <label className="t-mono text-[9px] uppercase text-muted-foreground block mb-1">
                          Memory score (0–100)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={scores[c.id] ?? ''}
                          onChange={(e) =>
                            setScores((prev) => ({ ...prev, [c.id]: Number(e.target.value) }))
                          }
                          placeholder="e.g. 82"
                          className="w-28 px-2 py-1.5 rounded-sm bg-background border border-border t-mono text-[12px] text-foreground focus:outline-none focus:border-primary transition-colors"
                        />
                      </div>
                      <button
                        onClick={() => runAction(c.id, 'score', { rarityScore: scores[c.id] })}
                        disabled={isBusy || scores[c.id] === undefined || scores[c.id] === null}
                        className="t-mono text-[10px] uppercase tracking-wide px-3 py-2 rounded-sm border border-primary/40 bg-primary/5 text-primary hover:bg-primary/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {isBusy ? 'Working…' : 'Verify & Score'}
                      </button>
                    </>
                  )}
                  {c.status === 'Validated' && (
                    <button
                      onClick={() => runAction(c.id, 'term-sheet')}
                      disabled={isBusy}
                      className="t-mono text-[10px] uppercase tracking-wide px-3 py-2 rounded-sm border border-blue-400/40 bg-blue-400/5 text-blue-400 hover:bg-blue-400/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <FileText className="w-3 h-3" />
                      {isBusy ? 'Releasing…' : 'Release Term Sheet'}
                    </button>
                  )}
                  {c.status === 'Term Sheet Issued' && (
                    <button
                      onClick={() => runAction(c.id, 'approve')}
                      disabled={isBusy}
                      className="t-mono text-[10px] uppercase tracking-wide px-3 py-2 rounded-sm border border-emerald-500/40 bg-emerald-500/5 text-emerald-500 hover:bg-emerald-500/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {isBusy ? 'Confirming…' : 'Confirm Approval'}
                    </button>
                  )}
                  {c.status === 'Approved' && (
                    <p className="t-mono text-[10px] text-muted-foreground">
                      Approved — contributor can claim via X402 settlement.
                    </p>
                  )}
                  {c.status === 'X402 Settled' && (
                    <p className="t-mono text-[10px] text-primary">Settled on-chain.</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
