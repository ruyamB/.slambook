import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from '../config/chain';

describe('resolveApiBaseUrl (where the treasury sends its x402 call)', () => {
  it('uses PUBLIC_API_BASE_URL first, without a trailing slash', () => {
    expect(resolveApiBaseUrl({ PUBLIC_API_BASE_URL: 'https://slambook.app/', VERCEL: '1', VERCEL_URL: 'x.vercel.app' }))
      .toMatchObject({ url: 'https://slambook.app', source: 'PUBLIC_API_BASE_URL', reachable: true });
  });
  it('on Vercel production, uses the production domain, never the protected deployment URL', () => {
    const r = resolveApiBaseUrl({ VERCEL: '1', VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'slambook.vercel.app', VERCEL_URL: 'slambook-abc123.vercel.app' });
    expect(r).toMatchObject({ url: 'https://slambook.vercel.app', source: 'VERCEL_PROJECT_PRODUCTION_URL', reachable: true });
  });
  it('refuses the deployment URL in production', () => {
    expect(resolveApiBaseUrl({ VERCEL: '1', VERCEL_ENV: 'production', VERCEL_URL: 'slambook-abc123.vercel.app' }).reachable).toBe(false);
  });
  it('allows the deployment URL on previews, with a warning', () => {
    const r = resolveApiBaseUrl({ VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_URL: 'slambook-git-x.vercel.app' });
    expect(r).toMatchObject({ source: 'VERCEL_URL', reachable: true });
    expect(r.warning).toMatch(/PUBLIC_API_BASE_URL/);
  });
  it('uses localhost for local runs, but not for a production server off Vercel', () => {
    expect(resolveApiBaseUrl({ PORT: '3011' })).toMatchObject({ url: 'http://localhost:3011', reachable: true });
    expect(resolveApiBaseUrl({ NODE_ENV: 'production' }).reachable).toBe(false);
  });
});
