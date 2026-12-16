import { describe, expect, it } from 'vitest';
import { loadConfig, slugify } from '@/lib/config';

describe('loadConfig', () => {
  it('applies documented defaults and derives the shop slug', () => {
    const config = loadConfig({});
    expect(config.shopTimezone).toBe('Africa/Tunis');
    expect(config.shopCountryCallingCode).toBe('+216');
    expect(config.publicBaseUrl).toBe('http://localhost:3000');
    expect(config.shopSlug).toBe('barber');
    expect(config.initialAdmin).toBeNull();
    expect(config.superAdmin).toBeNull();
    expect(config.logLevel).toBe('info');
  });

  it('slugifies the shop name when SHOP_SLUG is not set', () => {
    expect(slugify("Faysel's Barbershop")).toBe('faysel-s-barbershop');
    expect(loadConfig({ SHOP_NAME: "Faysel's Barbershop" }).shopSlug).toBe('faysel-s-barbershop');
    expect(loadConfig({ SHOP_NAME: 'X', SHOP_SLUG: 'custom-slug' }).shopSlug).toBe('custom-slug');
  });

  it('strips a trailing slash from PUBLIC_BASE_URL', () => {
    const config = loadConfig({ PUBLIC_BASE_URL: 'https://barber.example.com/' });
    expect(config.publicBaseUrl).toBe('https://barber.example.com');
  });

  it('rejects an invalid IANA time zone and country code', () => {
    expect(() => loadConfig({ SHOP_TIMEZONE: 'Mars/Olympus' })).toThrow(/SHOP_TIMEZONE/);
    expect(() => loadConfig({ SHOP_COUNTRY_CALLING_CODE: '216' })).toThrow(
      /SHOP_COUNTRY_CALLING_CODE/,
    );
  });

  it('fails fast at boot when SESSION_SECRET is missing', () => {
    expect(() => loadConfig({}, { requireSecrets: true })).toThrow(/SESSION_SECRET/);
    const config = loadConfig({ SESSION_SECRET: 'x'.repeat(32) }, { requireSecrets: true });
    expect(config.sessionSecret).toBe('x'.repeat(32));
  });

  it('requires seed-admin credentials as email/password pairs', () => {
    expect(() => loadConfig({ INITIAL_ADMIN_EMAIL: 'barber@test.local' })).toThrow(/INITIAL_ADMIN/);
    expect(() => loadConfig({ SUPER_ADMIN_PASSWORD: 'root-password-123' })).toThrow(/SUPER_ADMIN/);
    const config = loadConfig({
      INITIAL_ADMIN_EMAIL: 'Barber@Test.Local',
      INITIAL_ADMIN_PASSWORD: 'test-password-123',
      SUPER_ADMIN_EMAIL: 'root@test.local',
      SUPER_ADMIN_PASSWORD: 'root-password-123',
    });
    expect(config.initialAdmin).toEqual({
      email: 'barber@test.local',
      password: 'test-password-123',
    });
    expect(config.superAdmin?.email).toBe('root@test.local');
  });

  it('rejects a malformed seed email', () => {
    expect(() =>
      loadConfig({ INITIAL_ADMIN_EMAIL: 'nope', INITIAL_ADMIN_PASSWORD: 'test-password-123' }),
    ).toThrow(/INITIAL_ADMIN_EMAIL/);
  });
});
