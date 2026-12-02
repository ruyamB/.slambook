import dns from 'node:dns';

/**
 * DEVELOPMENT ONLY. Some home/ISP resolvers refuse Neon's database hostnames.
 * When DATABASE_DNS_SERVER is set (e.g. "1.1.1.1,1.0.0.1"), lookups for the
 * DATABASE_URL host alone are answered by that public resolver instead. The
 * hostname itself is unchanged, so TLS SNI and certificate checks still use it.
 * Never active in production or on Vercel.
 */
export function installDatabaseDnsOverride(): void {
  const servers = process.env.DATABASE_DNS_SERVER?.split(',').map((s) => s.trim()).filter(Boolean);
  if (!servers?.length || process.env.NODE_ENV === 'production' || process.env.VERCEL) return;
  let host: string;
  try {
    host = new URL(process.env.DATABASE_URL ?? '').hostname;
  } catch {
    return;
  }
  if (!host) return;

  const resolver = new dns.promises.Resolver();
  resolver.setServers(servers);
  const original = dns.lookup;

  type Callback = (err: NodeJS.ErrnoException | null, address?: string | dns.LookupAddress[], family?: number) => void;
  const patched = (hostname: string, options: unknown, callback?: Callback) => {
    const cb = (typeof options === 'function' ? options : callback) as Callback;
    const opts = (typeof options === 'object' && options !== null ? options : {}) as dns.LookupOptions;
    if (hostname !== host) return (original as (...a: unknown[]) => void).call(dns, hostname, options, callback);

    Promise.all([resolver.resolve4(hostname).catch(() => []), resolver.resolve6(hostname).catch(() => [])])
      .then(([v4, v6]) => {
        const addresses = [...v4.map((address) => ({ address, family: 4 })), ...v6.map((address) => ({ address, family: 6 }))];
        if (!addresses.length) return (original as (...a: unknown[]) => void).call(dns, hostname, options, callback);
        if (opts.all) cb(null, addresses);
        else cb(null, addresses[0].address, addresses[0].family);
      })
      .catch((err) => cb(err));
  };
  (dns as unknown as { lookup: unknown }).lookup = patched;
  console.log(`[db] dev DNS override: ${host} resolved via ${servers.join(', ')}`);
}
