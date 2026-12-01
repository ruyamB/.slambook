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

export const DIMENSION_LABELS = {
  dialogue: 'Talks back to the text',
  insight: 'Insight',
  presence: 'Personal presence',
  specificity: 'Specific detail',
  temporalDepth: 'Age & layers',
  visualCharacter: 'Visual character',
  effort: 'Effort',
  legibility: 'Legibility',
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
  /** Final score once approved, otherwise the AI suggestion. */
  score: number | null;
  aiScore: number | null;
  finalScore: number | null;
  dimensions: DimensionScores | null;
  rewardBaseUnits: string | null;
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
