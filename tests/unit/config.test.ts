import { describe, expect, it } from 'vitest';
import { loadConfig } from '@/lib/config';

const secrets = {
  ADMIN_PASSWORD_HASH: 'scrypt:c2FsdA==:aGFzaA==',
  SESSION_SECRET: 'x'.repeat(32),
};

describe('loadConfig', () => {
  it('applies documented defaults', () => {
    const config = loadConfig({});
    expect(config.shopTimezone).toBe('Africa/Tunis');
    expect(config.shopCountryCallingCode).toBe('+216');
    expect(config.publicBaseUrl).toBe('http://localhost:3000');
    expect(config.whatsapp.mode).toBe('manual');
    expect(config.google).toBeNull();
    expect(config.logLevel).toBe('info');
  });

  it('strips a trailing slash from PUBLIC_BASE_URL', () => {
    const config = loadConfig({ PUBLIC_BASE_URL: 'https://barber.example.com/' });
    expect(config.publicBaseUrl).toBe('https://barber.example.com');
  });

  it('rejects an invalid IANA time zone', () => {
    expect(() => loadConfig({ SHOP_TIMEZONE: 'Mars/Olympus' })).toThrow(/SHOP_TIMEZONE/);
  });

  it('rejects a malformed country calling code', () => {
    expect(() => loadConfig({ SHOP_COUNTRY_CALLING_CODE: '216' })).toThrow(
      /SHOP_COUNTRY_CALLING_CODE/,
    );
  });

  it('fails fast at boot when auth secrets are missing', () => {
    expect(() => loadConfig({}, { requireSecrets: true })).toThrow(/ADMIN_PASSWORD_HASH/);
    expect(() =>
      loadConfig({ ADMIN_PASSWORD_HASH: secrets.ADMIN_PASSWORD_HASH }, { requireSecrets: true }),
    ).toThrow(/SESSION_SECRET/);
  });

  it('accepts boot config when secrets are present', () => {
    const config = loadConfig(secrets, { requireSecrets: true });
    expect(config.adminPasswordHash).toBe(secrets.ADMIN_PASSWORD_HASH);
    expect(config.sessionSecret).toBe(secrets.SESSION_SECRET);
  });

  it('enables the WhatsApp Cloud API only when token and phone id are set', () => {
    expect(loadConfig({ WHATSAPP_TOKEN: 'token' }).whatsapp.mode).toBe('manual');
    const config = loadConfig({
      WHATSAPP_TOKEN: 'token',
      WHATSAPP_PHONE_NUMBER_ID: '123',
      WHATSAPP_APP_SECRET: 'secret',
    });
    expect(config.whatsapp).toMatchObject({ mode: 'cloud', phoneNumberId: '123' });
  });

  it('requires Google credentials as a pair', () => {
    expect(() => loadConfig({ GOOGLE_CALENDAR_ID: 'calendar' })).toThrow(/GOOGLE/);
    expect(() =>
      loadConfig({ GOOGLE_SERVICE_ACCOUNT_JSON: '{"client_email":"a@b.c","private_key":"k"}' }),
    ).toThrow(/GOOGLE/);
  });

  it('rejects malformed service account JSON', () => {
    expect(() =>
      loadConfig({ GOOGLE_SERVICE_ACCOUNT_JSON: '{}', GOOGLE_CALENDAR_ID: 'cal' }),
    ).toThrow(/GOOGLE_SERVICE_ACCOUNT_JSON/);
  });
});
