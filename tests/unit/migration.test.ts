import { readFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';

function apply(db: Database.Database, file: string) {
  db.exec(readFileSync(file, 'utf8').replaceAll('--> statement-breakpoint', ';'));
}

describe('multi-tenant migration on a populated database', () => {
  it('migrates legacy rows into shop 1 and drops the integration columns', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    apply(db, 'drizzle/0000_groovy_devos.sql');
    apply(db, 'drizzle/0001_abnormal_bulldozer.sql');

    db.prepare(
      "insert into services (name_fr, name_ar, minutes, active) values ('Coupe', 'حلاقة', 30, 1)",
    ).run();
    db.prepare("insert into hours (weekday, open, close) values (2, '09:00', '19:00')").run();
    db.prepare("insert into closures (date, note) values ('2026-12-20', 'Repos')").run();
    db.prepare("insert into settings (key, value) values ('buffer_minutes', '5')").run();
    db.prepare(
      "insert into bookings (id, service_id, start_at, end_at, client_name, client_phone, token, status, created_via, sync_status, created_at) values ('b1', 1, '2026-12-20T10:00:00.000Z', '2026-12-20T10:30:00.000Z', 'Ali', '+21612345678', 'tok-1', 'confirmed', 'client', 'synced', '2026-12-01T00:00:00.000Z')",
    ).run();

    apply(db, 'drizzle/0002_multi_tenant.sql');

    expect(db.prepare('select slug from shops').all()).toEqual([{ slug: 'barber' }]);
    expect(db.prepare('select shop_id, duration_minutes from services').get()).toMatchObject({
      shop_id: 1,
      duration_minutes: 30,
    });
    expect(db.prepare('select shop_id, weekday from hours').get()).toMatchObject({
      shop_id: 1,
      weekday: 2,
    });
    expect(db.prepare('select start_at, end_at, note from blocked_times').get()).toMatchObject({
      start_at: '2026-12-20T00:00:00.000Z',
      end_at: '2026-12-21T00:00:00.000Z',
      note: 'Repos',
    });
    expect(db.prepare('select shop_id, cancel_token from bookings').get()).toMatchObject({
      shop_id: 1,
      cancel_token: 'tok-1',
    });
    expect(db.prepare('select shop_id, key from settings').get()).toMatchObject({
      shop_id: 1,
      key: 'buffer_minutes',
    });
    expect(db.pragma('foreign_key_check')).toEqual([]);
    db.close();
  });
});
