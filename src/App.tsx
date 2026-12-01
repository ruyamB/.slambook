import { lazy, Suspense, useRef } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion, useReducedMotionConfig } from 'framer-motion';
import HomePage from './pages/HomePage';
import { WalletButton } from './components/WalletButton';
import { ToastProvider } from './components/ui';
import { Sky, Sparkle } from './components/dream';
import { useSlambookAuth } from './hooks/useSlambookAuth';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const HowPage = lazy(() => import('./pages/HowPage'));

function Nav() {
  const { walletAddress } = useSlambookAuth();
  const { pathname } = useLocation();
  const link = ({ isActive }: { isActive: boolean }) =>
    `label rounded-full px-3 py-1.5 text-sm transition-colors ${isActive ? 'bg-ink text-cloud' : 'hover:bg-cloud/70'}`;
  return (
    <header className="sticky top-3 z-30 mx-3 sm:mx-6">
      <div className="flex h-16 items-center justify-between gap-3 rounded-full bg-cloud/80 px-4 shadow-[0_12px_30px_-16px_rgb(42_39_102/0.5)] backdrop-blur-md sm:px-6">
        <Link to="/" className="group flex items-center gap-2" aria-label="Slambook home">
          <Sparkle className="size-5 text-dream transition-transform duration-500 group-hover:rotate-90" />
          <span className="pixel text-2xl">slambook</span>
        </Link>
        <nav className="flex items-center gap-1 sm:gap-2">
          <NavLink to="/how" className={(a) => `${link(a)} max-sm:hidden`}>How it pays</NavLink>
          {walletAddress && <NavLink to="/dashboard" className={(a) => `${link(a)} max-sm:hidden`}>My pages</NavLink>}
          {pathname !== '/admin' && <WalletButton size="sm" />}
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="mt-16 flex flex-wrap items-center justify-between gap-3 px-5 pb-8 sm:px-10">
      <p className="whisper text-xl text-ink-soft">the margins remember you.</p>
      <nav className="label flex gap-4 text-xs">
        <Link to="/how" className="hover:underline">How it pays</Link>
        <Link to="/how#privacy" className="hover:underline">Privacy</Link>
        <Link to="/admin" className="hover:underline">Review desk</Link>
      </nav>
    </footer>
  );
}

function NotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center px-4 text-center">
      <div>
        <p className="pixel text-[clamp(4rem,14vw,10rem)]">no page here</p>
        <p className="whisper mt-2 text-2xl text-ink-soft">you've been here before.</p>
        <Link to="/" className="rpg rpg-dream mt-8 text-xl"><span className="cursor" aria-hidden /><span>Go back to the sky</span></Link>
      </div>
    </div>
  );
}

/** Routes cross-fade through a soft blur, like waking from one dream into the next. */
function Pages() {
  const location = useLocation();
  const reduce = useReducedMotionConfig();
  const first = useRef(true);
  const isFirst = first.current;
  first.current = false;
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={reduce || isFirst ? false : { opacity: 0, filter: 'blur(12px)', y: 12 }}
        animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
        exit={reduce ? undefined : { opacity: 0, filter: 'blur(12px)', y: -8 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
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

export default function App() {
  const { pathname } = useLocation();
  return (
    <MotionConfig reducedMotion={import.meta.env.DEV && new URLSearchParams(location.search).has('still') ? 'always' : 'user'}>
      <ToastProvider>
        <Sky tone={pathname === '/admin' ? 'dusk' : 'day'} />
        <div className="flex min-h-dvh flex-col">
          <Nav />
          <main className="flex-1">
            <Pages />
          </main>
          <Footer />
        </div>
      </ToastProvider>
    </MotionConfig>
  );
}
