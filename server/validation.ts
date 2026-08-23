import { z } from 'zod';

export const ALGORAND_ADDRESS = z
  .string()
  .trim()
  .length(58, 'Algorand addresses are 58 characters')
  .regex(/^[A-Z2-7]+$/, 'Algorand addresses use Base32 (A-Z, 2-7)');

export const walletAddressSchema = z.object({
  walletAddress: ALGORAND_ADDRESS,
  network: z.enum(['mainnet', 'testnet']).optional().default('mainnet'),
});

export const challengeSchema = z.object({
  walletAddress: ALGORAND_ADDRESS,
  network: z.enum(['mainnet', 'testnet']).optional(),
});

export const contributionTypeSchema = z.enum(['pages', 'marginalia', 'memory']);

export const createContributionSchema = z.object({
  title: z.string().trim().min(1).max(300),
  author: z.string().trim().min(1).max(200),
  type: contributionTypeSchema.optional().default('marginalia'),
  annotation: z.string().trim().max(10000).optional().default(''),
  sha256Hash: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'Expected a 64-char hex SHA-256').optional(),
  rawMetadata: z.record(z.string(), z.unknown()).optional(),
});

export const signTransactionSchema = z.object({
  amountInMicroAlgos: z.union([z.number(), z.string()]).optional(),
});
