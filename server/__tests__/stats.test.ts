import { describe, expect, it } from 'vitest';

describe('public stats helpers', () => {
  it('maps treasury health to a coarse public band', async () => {
    process.env.DATABASE_URL ||= 'postgres://unused/unused';
    const { healthBand } = await import('../routes/stats');
    expect(healthBand(0, 0.5)).toBe('empty');
    expect(healthBand(null, null)).toBe('empty');
    expect(healthBand(60e6, 1.2)).toBe('strong');
    expect(healthBand(20e6, 0.4)).toBe('steady');
    expect(healthBand(5e6, 0.25)).toBe('low');
  });
  it('shortens wallets so the public ledger is not a directory of addresses', async () => {
    const { shortWallet } = await import('../routes/stats');
    expect(shortWallet('KGS57DEYWAKBBNPITSG7RFWPJPMOEJ27YXLA5P5RATCVZJDLYOCOGBLEFE')).toBe('KGS5…LEFE');
  });
});
