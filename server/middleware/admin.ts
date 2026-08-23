import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

export interface AdminRequest extends Request {
  admin?: { role: 'admin' };
}

function hmacKey(): string {
  return crypto.createHash('sha256').update(`slambook-admin:${process.env.ADMIN_PASSWORD}`).digest('hex');
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', hmacKey()).update(payload).digest('base64url');
}

/** Issues a time-limited HMAC-signed admin session token. */
export function issueAdminToken(): string {
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp: Date.now() + TOKEN_TTL_MS })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token: string): boolean {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;

  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

/** Express middleware: gate routes behind a valid admin session token. */
export function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  if (!process.env.ADMIN_PASSWORD) {
    return res.status(503).json({ error: 'Admin panel is not configured on this server' });
  }

  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Admin authentication required' });
  }

  if (!verifyToken(header.slice(7).trim())) {
    return res.status(401).json({ error: 'Invalid or expired admin session. Please sign in again.' });
  }

  req.admin = { role: 'admin' };
  return next();
}
