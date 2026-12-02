import { cn } from '@/lib/utils';

/**
 * The mark: a page with a folded corner and one ballpoint stroke in its margin.
 * The stroke is the only coloured thing in the logo, as it is in the product.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('size-6', className)} aria-hidden>
      <path d="M5 2.75h9.5L19.25 7.5v13.75H5z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M14.5 2.75V7.5h4.75" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M8 12.5c1.6-1.3 3.4 1.1 5-.2s2.6-.6 3.2.4" fill="none" stroke="var(--primary)" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M8 16.25h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".35" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', className)}>
      <LogoMark />
      <span className="text-[1.05rem]">Slambook</span>
    </span>
  );
}
