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
  status VARCHAR(30) NOT NULL DEFAULT 'Validated' CHECK (status IN ('Pending', 'Validated', 'Term Sheet Issued', 'Approved', 'X402 Settled')),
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

-- Status lifecycle: Pending -> Validated -> Term Sheet Issued -> Approved -> X402 Settled
-- Re-create the CHECK constraint idempotently to pick up new statuses
ALTER TABLE contributions DROP CONSTRAINT IF EXISTS contributions_status_check;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'contributions_status_check'
  ) THEN
    ALTER TABLE contributions ADD CONSTRAINT contributions_status_check
      CHECK (status IN ('Pending', 'Validated', 'Term Sheet Issued', 'Approved', 'X402 Settled'));
  END IF;
END $$;

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_contrib_wallet ON contributions(wallet_address);
CREATE INDEX IF NOT EXISTS idx_contrib_status ON contributions(status);
CREATE INDEX IF NOT EXISTS idx_contrib_type ON contributions(type);
CREATE INDEX IF NOT EXISTS idx_contrib_submitted ON contributions(submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_audits_contrib ON validator_audits(contribution_id);
CREATE INDEX IF NOT EXISTS idx_settle_recipient ON x402_settlements(recipient_address);
