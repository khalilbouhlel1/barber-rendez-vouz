import { eq } from 'drizzle-orm';
import { getIronSession, type IronSession, type SessionOptions } from 'iron-session';
import { cookies } from 'next/headers';
import { unauthorized } from 'next/navigation';
import type { Shop, User } from '@/db/schema';
import { shops, users } from '@/db/schema';
import { getConfig } from './config';
import { getDb } from './db';
import { logger } from './log';
import { verifyPassword } from './password';

export type AdminSession = {
  userId?: number;
  shopId?: number | null;
  email?: string;
  role?: 'barber' | 'super_admin';
  loggedInAt?: number;
};

export type CurrentUser = { user: User; shop: Shop | null };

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

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await getAdminSession();
  if (!session.userId) return null;
  const db = getDb();
  const user = db.select().from(users).where(eq(users.id, session.userId)).get();
  if (!user) return null;
  const shop = user.shopId
    ? (db.select().from(shops).where(eq(shops.id, user.shopId)).get() ?? null)
    : null;
  return { user, shop };
}

export async function requireBarber(): Promise<CurrentUser & { shop: Shop }> {
  const current = await getCurrentUser();
  if (!current) unauthorized();
  if (current.user.role !== 'barber' || !current.shop) unauthorized();
  return { user: current.user, shop: current.shop as Shop };
}

/** Backwards-compatible alias used by the admin routes. */
export const requireAdmin = requireBarber;

export async function requireSuperAdmin(): Promise<User> {
  const current = await getCurrentUser();
  if (!current) unauthorized();
  if (current.user.role !== 'super_admin') unauthorized();
  return current.user;
}

export async function authenticate(email: string, password: string): Promise<User | null> {
  const normalized = email.trim().toLowerCase();
  const user = getDb().select().from(users).where(eq(users.email, normalized)).get();
  const ok = user ? await verifyPassword(user.passwordHash, password) : false;
  if (!ok || !user) {
    logger.warn({ event: 'login_failed' }, 'login failed');
    return null;
  }
  return user;
}

export async function startSessionForUser(user: User): Promise<void> {
  const session = await getAdminSession();
  session.userId = user.id;
  session.shopId = user.shopId ?? null;
  session.email = user.email;
  session.role = user.role;
  session.loggedInAt = Date.now();
  await session.save();
  logger.info({ userId: user.id, shopId: user.shopId ?? null, role: user.role }, 'login succeeded');
}

export async function login(email: string, password: string): Promise<boolean> {
  const user = await authenticate(email, password);
  if (!user) return false;
  await startSessionForUser(user);
  return true;
}

export async function logout(): Promise<void> {
  const session = await getAdminSession();
  session.destroy();
}

export const logoutAdmin = logout;

export async function isLoggedIn(): Promise<boolean> {
  return (await getCurrentUser()) !== null;
}

export const isAdminLoggedIn = isLoggedIn;
