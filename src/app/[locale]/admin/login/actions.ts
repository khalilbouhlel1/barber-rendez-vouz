'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getCurrentUser, login } from '@/lib/auth';
import { logger } from '@/lib/log';
import { rateLimit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request';

export async function loginAction(locale: string, formData: FormData): Promise<void> {
  const ip = clientIp(await headers());
  const limit = rateLimit(`login:${ip}`, 5, 15 * 60_000);
  if (!limit.ok) {
    logger.warn({ reason: 'rate_limited' }, 'login rate limited');
    redirect(`/${locale}/admin/login?error=rate_limited`);
  }

  const email = String(formData.get('email') ?? '');
  const password = String(formData.get('password') ?? '');
  const ok = await login(email, password);
  if (!ok) {
    redirect(`/${locale}/admin/login?error=invalid`);
  }

  const current = await getCurrentUser();
  redirect(current?.user.role === 'super_admin' ? `/${locale}/platform` : `/${locale}/admin`);
}
