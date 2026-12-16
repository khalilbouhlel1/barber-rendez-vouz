import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { shops } from '@/db/schema';
import { seedShopData } from '@/domain/schedule';
import { openDb } from '@/lib/db';

export function createTestDb() {
  const handle = openDb(':memory:');
  migrate(handle.db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  // Migration 0002 seeds shop 1 (slug "barber"); adopt and complete it.
  handle.db
    .update(shops)
    .set({
      name: 'Salon Test',
      timezone: 'Africa/Tunis',
      countryCallingCode: '+216',
      phone: '+21612345678',
      paidUntil: '9999-12-31T00:00:00.000Z',
    })
    .run();
  const shop = handle.db.select().from(shops).get();
  if (!shop) throw new Error('seed shop missing');
  seedShopData(handle.db, shop.id);
  return { ...handle, shop, shopId: shop.id };
}
