-- ── Slambook Protocol PostgreSQL Database Schema (Algorand) ───────────

-- Enable UUID extension if available
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users / Accounts (keyed by Algorand 58-char Wallet Address)
CREATE TABLE IF NOT EXISTS users (
  wallet_address VARCHAR(58) PRIMARY KEY,
  network VARCHAR(32) DEFAULT 'mainnet',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ DEFAULT NOW(),
  nonce VARCHAR(64)
);

-- Ensure schema updates for existing tables
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'wallet_address') THEN
    ALTER TABLE users ALTER COLUMN wallet_address TYPE VARCHAR(58);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'network') THEN
    ALTER TABLE users ADD COLUMN network VARCHAR(32) DEFAULT 'mainnet';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'nonce_expires_at') THEN
    ALTER TABLE users ADD COLUMN nonce_expires_at TIMESTAMPTZ;
  END IF;
END $$;

-- 2. Physical Marginalia & Book Artifact Contributions
CREATE TABLE IF NOT EXISTS contributions (
  id VARCHAR(32) PRIMARY KEY,
  wallet_address VARCHAR(58) NOT NULL REFERENCES users(wallet_address) ON DELETE CASCADE,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('pages', 'marginalia', 'memory')),
  annotation TEXT NOT NULL,
  rarity_score INT NOT NULL CHECK (rarity_score BETWEEN 0 AND 100),
  status VARCHAR(30) NOT NULL DEFAULT 'Scoring' CHECK (status IN ('Scoring', 'In Review', 'Approved', 'Paying', 'Paid', 'Rejected', 'PayoutFailed')),
  tokens_earned INT NOT NULL DEFAULT 0,
  sha256_hash VARCHAR(64),
  raw_metadata JSONB DEFAULT '{}'::jsonb,
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'contributions' AND column_name = 'wallet_address') THEN
    ALTER TABLE contributions ALTER COLUMN wallet_address TYPE VARCHAR(58);
  END IF;
END $$;

-- 3. AI Multi-Agent Validator Audits
CREATE TABLE IF NOT EXISTS validator_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contribution_id VARCHAR(32) NOT NULL REFERENCES contributions(id) ON DELETE CASCADE,
  agent_id VARCHAR(50) NOT NULL,
  score NUMERIC(5, 2) NOT NULL,
  findings JSONB DEFAULT '{}'::jsonb,
  consensus_reached BOOLEAN DEFAULT TRUE,
  audited_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. HTTP 402 Autonomous Micro-Settlements Ledger
CREATE TABLE IF NOT EXISTS x402_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contribution_id VARCHAR(32) REFERENCES contributions(id) ON DELETE SET NULL,
  recipient_address VARCHAR(58) NOT NULL,
  amount_microalgos NUMERIC(20, 0) NOT NULL DEFAULT 0,
  amount_algo NUMERIC(18, 6) NOT NULL DEFAULT 0,
  tx_id VARCHAR(64),
  network VARCHAR(32) DEFAULT 'mainnet',
  status VARCHAR(20) NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
  settled_at TIMESTAMPTZ DEFAULT NOW()
);

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'x402_settlements' AND column_name = 'recipient_address') THEN
    ALTER TABLE x402_settlements ALTER COLUMN recipient_address TYPE VARCHAR(58);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'x402_settlements' AND column_name = 'amount_microalgos') THEN
    ALTER TABLE x402_settlements ADD COLUMN amount_microalgos NUMERIC(20, 0) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'x402_settlements' AND column_name = 'amount_algo') THEN
    ALTER TABLE x402_settlements ADD COLUMN amount_algo NUMERIC(18, 6) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'x402_settlements' AND column_name = 'tx_id') THEN
    ALTER TABLE x402_settlements ADD COLUMN tx_id VARCHAR(64);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'x402_settlements' AND column_name = 'network') THEN
    ALTER TABLE x402_settlements ADD COLUMN network VARCHAR(32) DEFAULT 'mainnet';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'x402_settlements' AND column_name = 'x402_tx_id') THEN
    ALTER TABLE x402_settlements ADD COLUMN x402_tx_id VARCHAR(64);
  END IF;
END $$;

-- Drop legacy EVM/Avalanche columns left over from the pre-Algorand schema
ALTER TABLE x402_settlements DROP COLUMN IF EXISTS amount_wei;
ALTER TABLE x402_settlements DROP COLUMN IF EXISTS amount_avax;
ALTER TABLE x402_settlements DROP COLUMN IF EXISTS tx_hash;
ALTER TABLE x402_settlements DROP COLUMN IF EXISTS chain_id;
ALTER TABLE users DROP COLUMN IF EXISTS chain_id;

-- ── Review + payout lifecycle (v2) ─────────────────────────────────────
-- Scoring -> In Review -> Approved -> Paying -> Paid
--                    \-> Rejected        \-> PayoutFailed (admin can retry)
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS ai_score INTEGER CHECK (ai_score BETWEEN 0 AND 100);
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS ai_scoring JSONB;
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS scoring_error TEXT;
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS scoring_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS image_phash VARCHAR(32);
-- Where the handwriting sits (16×16 hand-ink layout, one hex digit per cell = 256 chars):
-- duplicates need the page hash AND this layout AND the amount of handwriting to match.
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS hand_print VARCHAR(256);
ALTER TABLE contributions ALTER COLUMN hand_print TYPE VARCHAR(256);
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS final_score INTEGER CHECK (final_score BETWEEN 0 AND 100);
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS reward_base_units NUMERIC(20, 0);
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS reject_reason TEXT;
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS payout_tx_id VARCHAR(64);
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS payout_error TEXT;
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS payout_started_at TIMESTAMPTZ;

ALTER TABLE contributions DROP CONSTRAINT IF EXISTS contributions_status_check;
-- Upgrade rows from the original app: settled → Paid, unsettled (except Approved) → back to a reviewer.
UPDATE contributions SET status = 'In Review' WHERE status IN ('Pending', 'Validated', 'Term Sheet Issued');
UPDATE contributions SET status = 'Paid' WHERE status = 'X402 Settled';
-- Rows from the original app keep their old score as the final score.
UPDATE contributions SET final_score = rarity_score
 WHERE final_score IS NULL AND status IN ('Paid', 'Approved') AND rarity_score IS NOT NULL;

ALTER TABLE contributions ALTER COLUMN status SET DEFAULT 'Scoring';
ALTER TABLE contributions ADD CONSTRAINT contributions_status_check
  CHECK (status IN ('Scoring', 'In Review', 'Approved', 'Paying', 'Paid', 'Rejected', 'PayoutFailed'));

-- Uploaded page photos (kept so the admin can see what was scored)
CREATE TABLE IF NOT EXISTS contribution_images (
  contribution_id VARCHAR(32) PRIMARY KEY REFERENCES contributions(id) ON DELETE CASCADE,
  mime_type VARCHAR(64) NOT NULL,
  bytes BYTEA NOT NULL,
  sha256 VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- One upload per exact photo, enforced by the database (concurrent uploads included).
CREATE UNIQUE INDEX IF NOT EXISTS uniq_contribution_image_sha256 ON contribution_images(sha256);

-- x402 settlement receipts (v2): USDC atomic units + payer, one completed payout per contribution
-- CAIP-2 network ids are longer than 32 chars ("algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDe" is 40).
ALTER TABLE x402_settlements ALTER COLUMN network TYPE VARCHAR(64);
ALTER TABLE x402_settlements ADD COLUMN IF NOT EXISTS asset VARCHAR(32);
ALTER TABLE x402_settlements ADD COLUMN IF NOT EXISTS amount_base_units NUMERIC(20, 0);
ALTER TABLE x402_settlements ADD COLUMN IF NOT EXISTS payer VARCHAR(58);
-- CAIP-2 network ids ("algorand:...") mark v2 rows; legacy rows used "testnet"/"mainnet".
CREATE UNIQUE INDEX IF NOT EXISTS uniq_settle_v2_contribution
  ON x402_settlements(contribution_id) WHERE status = 'completed' AND network LIKE '%:%';

-- Visual classifier: the reviewer's meaning adjustment, and every decision kept as a training example
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS meaning_adjust INTEGER CHECK (meaning_adjust BETWEEN -20 AND 20);
CREATE TABLE IF NOT EXISTS scorer_training_examples (
  contribution_id VARCHAR(32) PRIMARY KEY REFERENCES contributions(id) ON DELETE CASCADE,
  type VARCHAR(32) NOT NULL,
  inputs JSONB NOT NULL,
  model TEXT,
  ai_score INTEGER,
  final_score INTEGER,
  meaning_adjust INTEGER NOT NULL DEFAULT 0,
  decision VARCHAR(16) NOT NULL CHECK (decision IN ('approved', 'rejected')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Treasury-aware quotes and the automatic payout policy (server/services/payoutFlow.ts)
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS quote_base_units NUMERIC(20, 0);
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS quoted_at TIMESTAMPTZ;
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS quote_expires_at TIMESTAMPTZ;
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS treasury_snapshot_base_units NUMERIC(20, 0);
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS policy_decision VARCHAR(16);
ALTER TABLE contributions ADD COLUMN IF NOT EXISTS policy_reasons JSONB;
-- Open reservations and daily automatic spend are summed on every quote.
CREATE INDEX IF NOT EXISTS idx_contrib_reserved ON contributions(status, quote_expires_at) WHERE quote_base_units > 0;
-- "Approved" rows from the original app were never paid under these rules: mark them
-- legacy so the payout code refuses them (a reviewer must re-open them deliberately).
UPDATE contributions SET policy_decision = 'legacy'
 WHERE status = 'Approved' AND policy_decision IS NULL AND quote_base_units IS NULL AND ai_scoring IS NULL;
CREATE INDEX IF NOT EXISTS idx_contrib_auto_today ON contributions(quoted_at, wallet_address) WHERE policy_decision = 'auto';

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_contrib_wallet ON contributions(wallet_address);
CREATE INDEX IF NOT EXISTS idx_contrib_status ON contributions(status);
CREATE INDEX IF NOT EXISTS idx_contrib_type ON contributions(type);
CREATE INDEX IF NOT EXISTS idx_contrib_submitted ON contributions(submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_audits_contrib ON validator_audits(contribution_id);
CREATE INDEX IF NOT EXISTS idx_settle_recipient ON x402_settlements(recipient_address);
