export type AlgorandWalletType = 'pera' | 'defly' | 'lute' | 'injected';
export type ContributionType = 'pages' | 'marginalia' | 'memory';

export type ContributionStatus =
  | 'Scoring'
  | 'In Review'
  | 'Approved'
  | 'Paying'
  | 'Paid'
  | 'Rejected'
  | 'PayoutFailed';

/** The marks the visual classifier measures from the photo (0–10 each). */
export const DIMENSION_LABELS = {
  handwriting: 'Handwriting',
  effort: 'Amount of marking',
  margins: 'Margin notes',
  visualCharacter: 'Colour & doodles',
  temporalDepth: 'Age & layers',
  photoQuality: 'Photo quality',
} as const;
export type Dimension = keyof typeof DIMENSION_LABELS;
export type DimensionScores = Partial<Record<Dimension, { score: number | null; reason?: string | null }>>;

export interface SlambookContribution {
  id: string;
  title: string;
  author: string;
  type: ContributionType;
  annotation: string;
  status: ContributionStatus;
  /** Final score once approved, otherwise the measured score. */
  score: number | null;
  aiScore: number | null;
  finalScore: number | null;
  dimensions: DimensionScores | null;
  rewardBaseUnits: string | null;
  /** What the treasury quoted for this page (USDC atomic units). */
  quoteBaseUnits?: string | null;
  /** auto: paid without review · review: a person checks first · deny: nothing to pay · manual: approved by a reviewer. */
  policyDecision?: 'auto' | 'review' | 'deny' | 'manual' | null;
  policyReasons?: string[] | null;
  payoutTxId: string | null;
  rejectReason: string | null;
  submittedAt: string;
  updatedAt: string;
}

export interface UploadInput {
  type: ContributionType;
  file: File;
  title?: string;
  author?: string;
}

export interface WalletAuthContextType {
  ready: boolean;
  walletAddress: string | null;
  activeWalletId: AlgorandWalletType | null;
  isConnecting: boolean;
  /** ALGO balance, formatted. */
  algoBalance: string | null;
  /** USDC balance in atomic units, or null before the first read. */
  usdcBaseUnits: string | null;
  /** Whether the wallet can receive USDC rewards (asset opt-in done). */
  usdcOptedIn: boolean | null;
  connectWallet: (walletType: AlgorandWalletType) => Promise<boolean>;
  disconnect: () => Promise<void>;
  enableUsdc: () => Promise<boolean>;
  contributions: SlambookContribution[];
  refreshContributions: () => Promise<void>;
  uploadPage: (input: UploadInput) => Promise<SlambookContribution | null>;
  fetchImage: (id: string) => Promise<string | null>;
  authError: string | null;
  clearError: () => void;
}
