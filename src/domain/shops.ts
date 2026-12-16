import { eq } from 'drizzle-orm';
import type { Shop } from '@/db/schema';
import { shops, users } from '@/db/schema';
import type { Config } from '@/lib/config';
import type { Db, DbExecutor } from '@/lib/db';
import { logger } from '@/lib/log';
import { hashPassword } from '@/lib/password';
import { seedShopData } from './schedule';

export const FAR_FUTURE_PAID_UNTIL = '9999-12-31T00:00:00.000Z';

export function getShopById(db: DbExecutor, shopId: number): Shop | undefined {
  return db.select().from(shops).where(eq(shops.id, shopId)).get();
}

export function getShopBySlug(db: DbExecutor, slug: string): Shop | undefined {
  return db.select().from(shops).where(eq(shops.slug, slug)).get();
}

export function listShops(db: DbExecutor): Shop[] {
  return db.select().from(shops).orderBy(shops.id).all();
}

/** A shop is bookable online only while `paid_until` is in the future. Null means unpaid. */
export function isShopPaid(shop: Shop, now: Date = new Date()): boolean {
  return shop.paidUntil !== null && new Date(shop.paidUntil).getTime() > now.getTime();
}

export function updatePaidUntil(db: DbExecutor, shopId: number, paidUntil: string | null): void {
  db.update(shops).set({ paidUntil }).where(eq(shops.id, shopId)).run();
}

export type CreateShopInput = {
  slug: string;
  name: string;
  timezone: string;
  countryCallingCode?: string;
  phone?: string | null;
  paidUntil: string | null;
  ownerEmail: string;
  ownerPassword: string;
};

export async function createShopWithOwner(
  db: Db,
  input: CreateShopInput,
): Promise<{ ok: true; shop: Shop } | { ok: false; error: string }> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
    return { ok: false, error: 'Slug invalide.' };
  }
  if (getShopBySlug(db, input.slug)) return { ok: false, error: 'Ce slug est déjà utilisé.' };
  const existingUser = db
    .select()
    .from(users)
    .where(eq(users.email, input.ownerEmail.toLowerCase()))
    .get();
  if (existingUser) return { ok: false, error: 'Cet email est déjà utilisé.' };

  const passwordHash = await hashPassword(input.ownerPassword);
  const shop = db.transaction((tx) => {
    const created = tx
      .insert(shops)
      .values({
        slug: input.slug,
        name: input.name.trim(),
        timezone: input.timezone,
        countryCallingCode: input.countryCallingCode ?? '+216',
        phone: input.phone ?? null,
        paidUntil: input.paidUntil,
        createdAt: new Date().toISOString(),
      })
      .returning()
      .get();
    seedShopData(tx, created.id);
    tx.insert(users)
      .values({
        shopId: created.id,
        email: input.ownerEmail.toLowerCase(),
        passwordHash,
        role: 'barber',
        createdAt: new Date().toISOString(),
      })
      .run();
    return created;
  });
  return { ok: true, shop };
}

/**
 * Boot-time seed: default shop (from config) + first barber/super-admin users,
 * only when absent. Existing migrated rows (shop 1) are adopted and completed.
 */
export async function ensureBootstrap(db: Db, config: Config): Promise<Shop> {
  let shop = getShopBySlug(db, config.shopSlug);
  if (!shop) {
    const legacy = db.select().from(shops).where(eq(shops.id, 1)).get();
    if (legacy) {
      db.update(shops)
        .set({
          slug: config.shopSlug,
          name: legacy.name === 'Barber' ? config.shopName : legacy.name,
          timezone: legacy.timezone === 'Africa/Tunis' ? config.shopTimezone : legacy.timezone,
          phone: legacy.phone ?? config.shopPhone,
          countryCallingCode: config.shopCountryCallingCode,
        })
        .where(eq(shops.id, legacy.id))
        .run();
      shop = getShopById(db, legacy.id);
    } else {
      shop = db
        .insert(shops)
        .values({
          slug: config.shopSlug,
          name: config.shopName,
          timezone: config.shopTimezone,
          countryCallingCode: config.shopCountryCallingCode,
          phone: config.shopPhone,
          paidUntil: FAR_FUTURE_PAID_UNTIL,
          createdAt: new Date().toISOString(),
        })
        .returning()
        .get();
    }
  }
  if (!shop) throw new Error('Default shop could not be created');

  seedShopData(db, shop.id);

  const userCount = db.select().from(users).all().length;
  if (userCount === 0) {
    if (!config.initialAdmin) {
      throw new Error(
        'Config error: INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are required on first boot',
      );
    }
    db.insert(users)
      .values({
        shopId: shop.id,
        email: config.initialAdmin.email,
        passwordHash: await hashPassword(config.initialAdmin.password),
        role: 'barber',
        createdAt: new Date().toISOString(),
      })
      .run();
    logger.info({ shopId: shop.id }, 'initial barber user seeded');
  }

  if (config.superAdmin) {
    const existing = db.select().from(users).where(eq(users.email, config.superAdmin.email)).get();
    if (!existing) {
      db.insert(users)
        .values({
          shopId: null,
          email: config.superAdmin.email,
          passwordHash: await hashPassword(config.superAdmin.password),
          role: 'super_admin',
          createdAt: new Date().toISOString(),
        })
        .run();
      logger.info({ event: 'super_admin_seeded' }, 'super-admin user seeded');
    }
  }

  return shop;
}
