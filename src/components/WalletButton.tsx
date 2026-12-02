import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Copy, ExternalLink, LayoutDashboard, LogOut, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { useSlambookAuth } from '@/hooks/useSlambookAuth';
import { ALGORAND, SUPPORTED_WALLETS, formatUsdc, shortAddress } from '@/config/algorand';
import type { AlgorandWalletType } from '@/types/slambook';

type Size = 'default' | 'lg' | 'xl';

/** Connect: a wallet picker dialog. Connected: an account chip with a menu. */
export function WalletButton({ size = 'default', label = 'Connect wallet', goTo = '/dashboard' }: { size?: Size; label?: string; goTo?: string | null }) {
  const { walletAddress, usdcBaseUnits, connectWallet, disconnect } = useSlambookAuth();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<AlgorandWalletType | null>(null);
  const navigate = useNavigate();

  const pick = async (id: AlgorandWalletType) => {
    setPending(id);
    const ok = await connectWallet(id);
    setPending(null);
    if (ok) {
      setOpen(false);
      if (goTo) navigate(goTo);
    }
  };

  if (walletAddress) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size={size === 'default' ? 'lg' : size} className="gap-2.5 font-medium">
            <span className="size-2 rounded-full bg-settled" aria-hidden />
            <span className="num">{formatUsdc(usdcBaseUnits)} USDC</span>
            <span className="font-mono text-xs text-muted-foreground max-sm:hidden">{shortAddress(walletAddress)}</span>
            <ChevronDown data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="font-mono text-xs font-normal text-muted-foreground">{shortAddress(walletAddress)}</DropdownMenuLabel>
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => navigate('/dashboard')}><LayoutDashboard />Dashboard</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => { void navigator.clipboard.writeText(walletAddress); toast.success('Address copied'); }}><Copy />Copy address</DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={ALGORAND.explorerAccountUrl(walletAddress)} target="_blank" rel="noreferrer"><ExternalLink />View on Lora</a>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => { void disconnect(); navigate('/'); }}><LogOut />Disconnect</DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <>
      <Button size={size} onClick={() => setOpen(true)}>
        {size !== 'default' && <Wallet data-icon="inline-start" />}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Connect a wallet</DialogTitle>
            <DialogDescription>Algorand testnet. Your wallet signs one message to sign in; it never shares keys.</DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-1.5">
            {SUPPORTED_WALLETS.map((w) => (
              <li key={w.id}>
                <Button
                  variant="outline"
                  size="xl"
                  className="w-full justify-between px-4 font-medium"
                  disabled={!!pending}
                  onClick={() => pick(w.id)}
                >
                  <span>{w.name}</span>
                  {pending === w.id ? <Spinner /> : <span className="text-sm font-normal text-muted-foreground">{w.hint}</span>}
                </Button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
