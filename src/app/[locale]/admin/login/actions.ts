'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { loginAdmin } from '@/lib/auth';
import { logger } from '@/lib/log';
import { rateLimit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function loginAction(locale: string, formData: FormData): Promise<void> {
  const ip = clientIp(await headers());
  const limit = rateLimit(`login:${ip}`, 5, 15 * 60_000);
  if (!limit.ok) {
    logger.warn({ reason: 'rate_limited' }, 'admin login rate limited');
    redirect(`/${locale}/admin/login?error=rate_limited`);
  }

  const password = String(formData.get('password') ?? '');
  // Slows brute force even inside the allowed window.
  await delay(400);
  const ok = await loginAdmin(password);
  if (!ok) {
    logger.warn({ reason: 'invalid_password' }, 'admin login failed');
    redirect(`/${locale}/admin/login?error=invalid`);
  }

  logger.info({ event: 'admin_login' }, 'admin login succeeded');
  redirect(`/${locale}/admin`);
}
