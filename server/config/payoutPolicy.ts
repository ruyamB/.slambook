/**
 * The payout parameters: how the treasury balance shapes quotes, and when a page
 * is paid automatically. All read from env, with conservative testnet defaults.
 * Amounts are stored in USDC atomic units (6 decimals).
 */
export interface PayoutPolicy {
  /** USDC per score point before the type multiplier (today's formula). */
  usdcPerPoint: number;
  /** Never paid out: kept back for retries and safety. */
  floatBaseUnits: number;
  /** Treasury balance (after float and reservations) at which quotes are 1× nominal. */
  targetBaseUnits: number;
  /** Quotes scale between these multiples of nominal as the treasury empties or fills. */
  healthMin: number;
  healthMax: number;
  /** One page may take at most this share of the available treasury. */
  maxSharePerPage: number;
  /** The least a page with real handwriting gets while the treasury has funds. */
  floorBaseUnits: number;
  /** Quotes below this are not worth an on-chain transfer: the treasury counts as empty. */
  minPayableBaseUnits: number;

  /** Kill switch for automatic payouts. */
  autoEnabled: boolean;
  /** Below this measured score, a person looks first. */
  autoMinScore: number;
  /** Above this quote, a person looks first. */
  autoMaxBaseUnits: number;
  /** Per-wallet limits over the last 24 h for automatic payouts. */
  walletDailyMaxBaseUnits: number;
  walletDailyMaxPages: number;
  /** Treasury-wide limit over the last 24 h for automatic payouts (circuit breaker). */
  globalDailyMaxBaseUnits: number;
  /** Share of auto-eligible pages sent to review anyway, to keep the classifier honest. */
  auditSampleRate: number;
  /** How long a quote reserves treasury funds while waiting for review. */
  quoteTtlMinutes: number;
}

const usdc = (v: number) => Math.round(v * 1e6);

function num(env: NodeJS.ProcessEnv, key: string, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

export function readPayoutPolicy(env: NodeJS.ProcessEnv = process.env): PayoutPolicy {
  const healthMin = num(env, 'HEALTH_MIN', 0.25, 0, 10);
  return {
    usdcPerPoint: num(env, 'REWARD_USDC_PER_POINT', 0.01, 0, 1),
    floatBaseUnits: usdc(num(env, 'TREASURY_FLOAT', 2)),
    targetBaseUnits: Math.max(1, usdc(num(env, 'TREASURY_TARGET', 50))),
    healthMin,
    healthMax: Math.max(healthMin, num(env, 'HEALTH_MAX', 2, 0, 10)),
    maxSharePerPage: num(env, 'MAX_SHARE_PER_PAGE', 0.03, 0, 1),
    floorBaseUnits: usdc(num(env, 'FLOOR_USDC', 0.02)),
    minPayableBaseUnits: Math.max(1, usdc(num(env, 'MIN_PAYABLE_USDC', 0.001))),
    autoEnabled: !/^(0|false|off|no)$/i.test(env.AUTO_PAYOUT_ENABLED ?? 'true'),
    autoMinScore: num(env, 'AUTO_MIN_SCORE', 30, 0, 100),
    autoMaxBaseUnits: usdc(num(env, 'AUTO_MAX_USDC', 1)),
    walletDailyMaxBaseUnits: usdc(num(env, 'WALLET_DAILY_MAX_USDC', 3)),
    walletDailyMaxPages: num(env, 'WALLET_DAILY_MAX_PAGES', 5),
    globalDailyMaxBaseUnits: usdc(num(env, 'GLOBAL_DAILY_MAX_USDC', 10)),
    auditSampleRate: num(env, 'AUDIT_SAMPLE_RATE', 0.05, 0, 1),
    quoteTtlMinutes: num(env, 'QUOTE_TTL_MIN', 60, 1),
  };
}
