'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { authenticate, startSessionForUser } from '@/lib/auth';
import { logger } from '@/lib/log';
import { rateLimit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request';

export async function loginAction(locale: string, formData: FormData): Promise<void> {
  const email = String(formData.get('email') ?? '');
  const password = String(formData.get('password') ?? '');
  const user = await authenticate(email, password);

  if (!user) {
    const ip = clientIp(await headers());
    const limit = rateLimit(`login:${ip}`, 5, 15 * 60_000);
    if (!limit.ok) {
      logger.warn({ reason: 'rate_limited' }, 'login rate limited');
      redirect(`/${locale}/admin/login?error=rate_limited`);
    }
    redirect(`/${locale}/admin/login?error=invalid`);
  }

  // Super-admins are exempt from the login rate limit; barbers are not.
  if (user.role !== 'super_admin') {
    const ip = clientIp(await headers());
    const limit = rateLimit(`login:${ip}`, 5, 15 * 60_000);
    if (!limit.ok) {
      logger.warn({ userId: user.id, reason: 'rate_limited' }, 'login rate limited');
      redirect(`/${locale}/admin/login?error=rate_limited`);
    }
  }

  await startSessionForUser(user);
  redirect(user.role === 'super_admin' ? `/${locale}/platform` : `/${locale}/admin`);
}
