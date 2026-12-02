import { lazy, Suspense, useEffect } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion, useReducedMotionConfig } from 'framer-motion';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/brand';
import { WalletButton } from '@/components/WalletButton';
import { useSlambookAuth } from '@/hooks/useSlambookAuth';
import { cn } from '@/lib/utils';
import HomePage from '@/pages/HomePage';

const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const AdminPage = lazy(() => import('@/pages/AdminPage'));
const HowPage = lazy(() => import('@/pages/HowPage'));

function TopBar() {
  const { walletAddress } = useSlambookAuth();
  const { pathname } = useLocation();
  const link = ({ isActive }: { isActive: boolean }) =>
    cn('rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground', isActive && 'text-foreground font-medium');
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-5 sm:px-8">
        <Link to="/" aria-label="Slambook home"><Logo /></Link>
        <nav className="flex items-center gap-1 max-sm:hidden" aria-label="Main">
          {walletAddress && <NavLink to="/dashboard" className={link}>Dashboard</NavLink>}
          <NavLink to="/how" className={link}>How it works</NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <Badge variant="outline" className="gap-1.5 font-normal text-muted-foreground max-md:hidden">
            <span className="size-1.5 rounded-full bg-settled" aria-hidden />Algorand testnet
          </Badge>
          {pathname !== '/admin' && <WalletButton />}
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted-foreground sm:px-8">
        <p>Paid in testnet USDC over x402 on Algorand.</p>
        <nav className="flex gap-5" aria-label="Footer">
          <Link to="/how" className="hover:text-foreground">How it works</Link>
          <Link to="/how#privacy" className="hover:text-foreground">Privacy</Link>
          <Link to="/admin" className="hover:text-foreground">Review desk</Link>
        </nav>
      </div>
    </footer>
  );
}

function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-start justify-center gap-4 px-5">
      <p className="num text-sm text-muted-foreground">404</p>
      <h1 className="display text-5xl">This page doesn't exist.</h1>
      <Button asChild size="lg"><Link to="/">Back to Slambook</Link></Button>
    </div>
  );
}

function Pages() {
  const location = useLocation();
  const reduce = useReducedMotionConfig();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={reduce ? undefined : { opacity: 0 }}
        transition={{ duration: 0.18 }}
      >
        <Suspense fallback={<div className="h-[60vh]" />}>
          <Routes location={location}>
            <Route path="/" element={<HomePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/how" element={<HowPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

/** Wallet errors surface as one toast, wherever they happen. */
function AuthErrors() {
  const { authError, clearError } = useSlambookAuth();
  useEffect(() => {
    if (!authError) return;
    toast.error(authError);
    clearError();
  }, [authError, clearError]);
  return null;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={200}>
        <div className="flex min-h-dvh flex-col">
          <TopBar />
          <main className="flex-1">
            <Pages />
          </main>
          <Footer />
        </div>
        <AuthErrors />
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </MotionConfig>
  );
}
