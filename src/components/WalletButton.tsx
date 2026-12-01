import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useSlambookAuth } from '../hooks/useSlambookAuth';
import { SUPPORTED_WALLETS, formatUsdc, shortAddress } from '../config/algorand';
import type { AlgorandWalletType } from '../types/slambook';
import { Magnetic, Sparkle } from './dream';

/**
 * The wallet story in one control. CONNECT WALLET opens an RPG choice box in
 * place; once connected it shows the address and USDC balance.
 */
export function WalletButton({
  size = 'md',
  label = 'Connect wallet',
  goTo = '/dashboard',
  tone = 'dream',
}: {
  size?: 'sm' | 'md' | 'xl';
  label?: string;
  goTo?: string | null;
  tone?: 'dream' | 'plain';
}) {
  const { walletAddress, usdcBaseUnits, connectWallet, disconnect, isConnecting } = useSlambookAuth();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<AlgorandWalletType | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = async (id: AlgorandWalletType) => {
    setPending(id);
    const ok = await connectWallet(id);
    setPending(null);
    if (ok) {
      setOpen(false);
      if (goTo) navigate(goTo);
    }
  };

  const sizing = size === 'xl' ? 'px-7 py-5 text-2xl sm:text-3xl' : size === 'sm' ? 'px-3 py-2 text-sm sm:px-4 sm:text-base' : 'text-lg';

  const panel = (children: React.ReactNode) => (
    <AnimatePresence>
      {open && (
        <motion.div
          role="menu"
          initial={{ opacity: 0, y: -6, scale: 0.96, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -4, scale: 0.98, filter: 'blur(4px)', transition: { duration: 0.15 } }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className={`absolute z-40 mt-3 w-[min(21rem,calc(100vw-2rem))] origin-top rounded-[12px] border-[3px] border-ink bg-cloud p-2 shadow-[inset_0_0_0_2px_#fbfbff,inset_0_0_0_4px_rgb(42_39_102/0.18),0_24px_50px_-18px_rgb(42_39_102/0.55)] ${size === 'xl' ? 'left-0' : 'right-0'}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (walletAddress) {
    return (
      <div ref={ref} className="relative">
        <button onClick={() => setOpen((o) => !o)} className={`rpg ${sizing}`} aria-expanded={open}>
          <Sparkle className="size-3.5 text-dream" twinkle={false} />
          <span className="num max-sm:hidden">{shortAddress(walletAddress)}</span>
          <span className="num text-dream-deep">{formatUsdc(usdcBaseUnits)} USDC</span>
        </button>
        {panel(
          <>
            <button
              onClick={() => { setOpen(false); navigate('/dashboard'); }}
              className="group flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-haze"
            >
              <span className="size-2.5 rounded-full bg-transparent group-hover:bg-dream" />
              <span className="pixel text-xl">My pages</span>
            </button>
            <button
              onClick={() => { setOpen(false); void disconnect(); navigate('/'); }}
              className="group flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-haze"
            >
              <LogOut className="size-4" strokeWidth={2.5} />
              <span className="pixel text-xl">Wake up (disconnect)</span>
            </button>
          </>,
        )}
      </div>
    );
  }

  return (
    <div ref={ref} className="relative">
      <Magnetic strength={size === 'xl' ? 0.18 : 0.12}>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="menu"
          className={`rpg ${tone === 'dream' ? 'rpg-dream' : ''} ${sizing}`}
        >
          <span className="cursor" aria-hidden />
          <span>{size === 'sm' ? <><span className="sm:hidden">Connect</span><span className="max-sm:hidden">{label}</span></> : label}</span>
        </button>
      </Magnetic>
      {panel(
        <>
          <p className="whisper px-3 pt-1 pb-2 text-xl text-ink-soft">which door is yours?</p>
          {SUPPORTED_WALLETS.map((w, i) => (
            <motion.button
              key={w.id}
              role="menuitem"
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0, transition: { delay: 0.04 * i } }}
              disabled={isConnecting}
              onClick={() => pick(w.id)}
              className="group flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-haze disabled:opacity-60"
            >
              <span className="flex items-center gap-3">
                <span className="h-3 w-2.5 bg-transparent [clip-path:polygon(0_0,100%_50%,0_100%)] group-hover:bg-ink group-focus-visible:bg-ink" />
                <span>
                  <span className="pixel block text-xl leading-tight">{w.name}</span>
                  <span className="text-sm text-ink-soft">{w.hint}</span>
                </span>
              </span>
              {pending === w.id && <span className="label text-xs text-dream-deep">opening…</span>}
            </motion.button>
          ))}
          <p className="px-3 pt-2 pb-1 text-sm text-ink-soft">Algorand testnet · rewards arrive as USDC</p>
        </>,
      )}
    </div>
  );
}
