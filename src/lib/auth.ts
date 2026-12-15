import { scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { getIronSession, type IronSession, type SessionOptions } from 'iron-session';
import { unauthorized } from 'next/navigation';
import { getConfig } from './config';

export type AdminSession = { isAdmin?: boolean; loggedInAt?: number };

export const SESSION_COOKIE = 'barber_admin';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function sessionOptions(): SessionOptions {
  const config = getConfig();
  if (!config.sessionSecret) throw new Error('Config error: SESSION_SECRET is required');
  return {
    cookieName: SESSION_COOKIE,
    password: config.sessionSecret,
    ttl: SESSION_TTL_SECONDS,
    cookieOptions: {
      httpOnly: true,
      secure: config.nodeEnv === 'production',
      sameSite: 'lax',
      maxAge: SESSION_TTL_SECONDS,
      path: '/',
    },
  };
}

export async function getAdminSession(): Promise<IronSession<AdminSession>> {
  return getIronSession<AdminSession>(await cookies(), sessionOptions());
}

export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session.isAdmin) unauthorized();
  return session;
}

/** scrypt with the parameters used by scripts/hash-password.ts, constant-time compare. */
export function verifyAdminPassword(password: string): boolean {
  const stored = getConfig().adminPasswordHash;
  if (!stored) return false;
  const [scheme, saltBase64, hashBase64] = stored.split(':');
  if (scheme !== 'scrypt' || !saltBase64 || !hashBase64) return false;
  const salt = Buffer.from(saltBase64, 'base64');
  const expected = Buffer.from(hashBase64, 'base64');
  const actual = scryptSync(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function loginAdmin(password: string): Promise<boolean> {
  if (!verifyAdminPassword(password)) return false;
  const session = await getAdminSession();
  session.isAdmin = true;
  session.loggedInAt = Date.now();
  await session.save();
  return true;
}

export async function logoutAdmin(): Promise<void> {
  const session = await getAdminSession();
  session.destroy();
}

export async function isAdminLoggedIn(): Promise<boolean> {
  const session = await getAdminSession();
  return session.isAdmin === true;
}
