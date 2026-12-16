'use server';

import { redirect } from 'next/navigation';
import { createShopWithOwner, getShopById, updatePaidUntil } from '@/domain/shops';
import { logout, requireSuperAdmin } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { logger } from '@/lib/log';
import { addDays, startOfDateUtc } from '@/lib/time';

function platformUrl(locale: string, params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const suffix = query.toString();
  return `/${locale}/platform${suffix ? `?${suffix}` : ''}`;
}

export async function logoutPlatformAction(locale: string): Promise<void> {
  await logout();
  redirect(`/${locale}/admin/login`);
}

export async function savePaidUntilAction(locale: string, formData: FormData): Promise<void> {
  await requireSuperAdmin();
  const shopId = Number(formData.get('shopId'));
  const clear = formData.get('clear') === '1';
  const date = String(formData.get('paidUntilDate') ?? '');
  const db = getDb();
  const shop = Number.isInteger(shopId) ? getShopById(db, shopId) : undefined;
  if (!shop) redirect(platformUrl(locale, { error: 'invalid' }));

  let paidUntil: string | null = null;
  if (!clear) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      redirect(platformUrl(locale, { error: 'invalid' }));
    }
    const endExclusive = startOfDateUtc(addDays(date, 1), shop.timezone);
    paidUntil = new Date(endExclusive - 1).toISOString();
  }
  updatePaidUntil(db, shop.id, paidUntil);
  logger.info({ shopId: shop.id, paidUntil }, 'shop paid_until updated');
  redirect(platformUrl(locale, { message: 'saved' }));
}

export async function createShopAction(locale: string, formData: FormData): Promise<void> {
  await requireSuperAdmin();
  const slug = String(formData.get('slug') ?? '')
    .trim()
    .toLowerCase();
  const name = String(formData.get('name') ?? '').trim();
  const timezone = String(formData.get('timezone') ?? 'Africa/Tunis').trim() || 'Africa/Tunis';
  const phone = String(formData.get('phone') ?? '').trim() || null;
  const paidDate = String(formData.get('paidUntilDate') ?? '').trim();
  const email = String(formData.get('email') ?? '')
    .trim()
    .toLowerCase();
  const password = String(formData.get('password') ?? '');

  let paidUntil: string | null = null;
  if (paidDate) {
    paidUntil = new Date(startOfDateUtc(addDays(paidDate, 1), timezone) - 1).toISOString();
  }

  const result = await createShopWithOwner(getDb(), {
    slug,
    name,
    timezone,
    phone,
    paidUntil,
    ownerEmail: email,
    ownerPassword: password,
  });
  if (!result.ok) {
    logger.warn({ reason: result.error, action: 'shop_create' }, 'shop creation rejected');
    redirect(platformUrl(locale, { error: 'invalid' }));
  }
  logger.info({ shopId: result.shop.id, slug: result.shop.slug }, 'shop created');
  redirect(platformUrl(locale, { message: 'created' }));
}
