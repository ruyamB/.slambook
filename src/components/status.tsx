import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { ContributionStatus } from '@/types/slambook';

type Tone = 'pending' | 'review' | 'settled' | 'failed' | 'muted';

const STATUS: Record<ContributionStatus, { label: string; tone: Tone }> = {
  Scoring: { label: 'Not measured', tone: 'review' },
  'In Review': { label: 'In review', tone: 'review' },
  Approved: { label: 'Paying', tone: 'pending' },
  Paying: { label: 'Paying', tone: 'pending' },
  Paid: { label: 'Paid', tone: 'settled' },
  Rejected: { label: 'Not paid', tone: 'muted' },
  PayoutFailed: { label: 'Payout failed', tone: 'failed' },
};

const TONE_CLASS: Record<Tone, string> = {
  pending: 'bg-pending-soft text-pending',
  review: 'bg-review-soft text-review',
  settled: 'bg-settled-soft text-settled',
  failed: 'bg-failed-soft text-failed',
  muted: 'bg-muted text-muted-foreground',
};

export function statusLabel(s: ContributionStatus): string {
  return STATUS[s]?.label ?? s;
}

/** The one place a status gets a colour. */
export function StatusBadge({ status, className }: { status: ContributionStatus; className?: string }) {
  const { label, tone } = STATUS[status] ?? { label: status, tone: 'muted' as Tone };
  return (
    <Badge variant="secondary" className={cn('gap-1.5 border-transparent font-medium', TONE_CLASS[tone], className)}>
      <span className={cn('size-1.5 rounded-full bg-current', tone === 'pending' && 'animate-pulse')} aria-hidden />
      {label}
    </Badge>
  );
}

const STEPS = ['Measured', 'Decided', 'Paid'] as const;

function stepIndex(s: ContributionStatus): number {
  switch (s) {
    case 'Scoring': return 0;
    case 'In Review': return 1;
    case 'Approved':
    case 'Paying':
    case 'PayoutFailed': return 2;
    case 'Paid': return 3;
    default: return 1;
  }
}

/** Measured → Decided → Paid, as a compact three-segment track. */
export function PayoutTrack({ status, className }: { status: ContributionStatus; className?: string }) {
  const done = stepIndex(status);
  const failed = status === 'PayoutFailed';
  return (
    <ol className={cn('flex items-center gap-1', className)} aria-label={`Progress: ${statusLabel(status)}`}>
      {STEPS.map((step, i) => {
        const complete = i < done;
        const current = i === done && status !== 'Rejected';
        return (
          <li key={step} className="flex flex-1 flex-col gap-1.5">
            <span
              className={cn(
                'h-1 rounded-full bg-border transition-colors duration-500',
                complete && 'bg-primary',
                complete && i === 2 && 'bg-settled',
                current && 'bg-primary/40',
                failed && i === 2 && 'bg-failed',
              )}
            />
            <span className={cn('flex items-center gap-1 text-xs text-muted-foreground', complete && 'text-foreground')}>
              {complete && <Check className="size-3" aria-hidden />}
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
