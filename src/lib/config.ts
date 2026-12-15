import { z } from 'zod';

export const E164 = /^\+[1-9]\d{7,14}$/;
export const SCRYPT_HASH = /^scrypt:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/;

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function isServiceAccountJson(value: string): boolean {
  try {
    const parsed = JSON.parse(value) as { client_email?: unknown; private_key?: unknown };
    return typeof parsed.client_email === 'string' && typeof parsed.private_key === 'string';
  } catch {
    return false;
  }
}

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_PATH: z.string().min(1).default('.data/barber.db'),
  BACKUP_DIR: z.string().min(1).default('backups'),
  PUBLIC_BASE_URL: z.url().default('http://localhost:3000'),
  SHOP_TIMEZONE: z
    .string()
    .default('Africa/Tunis')
    .refine(isValidTimeZone, 'SHOP_TIMEZONE must be a valid IANA time zone'),
  SHOP_COUNTRY_CALLING_CODE: z
    .string()
    .regex(/^\+\d{1,4}$/, 'SHOP_COUNTRY_CALLING_CODE must look like +216')
    .default('+216'),
  SHOP_PHONE: z.string().regex(E164, 'SHOP_PHONE must be E.164, e.g. +21612345678').optional(),
  SHOP_NAME: z.string().min(1).default('Barber'),
  ADMIN_PASSWORD_HASH: z
    .string()
    .regex(SCRYPT_HASH, 'ADMIN_PASSWORD_HASH must be scrypt:<salt>:<hash>')
    .optional(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters').optional(),
  GOOGLE_SERVICE_ACCOUNT_JSON: z
    .string()
    .refine(isServiceAccountJson, 'GOOGLE_SERVICE_ACCOUNT_JSON must be a service account JSON')
    .optional(),
  GOOGLE_CALENDAR_ID: z.string().min(1).optional(),
  WHATSAPP_TOKEN: z.string().min(1).optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
  WHATSAPP_TEMPLATE_NAME: z.string().min(1).default('appointment_reminder'),
  WHATSAPP_TEMPLATE_LANG: z.string().min(2).default('fr'),
  WHATSAPP_APP_SECRET: z.string().min(1).optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().min(1).optional(),
  LOG_LEVEL: z.enum(['error', 'warn', 'info']).default('info'),
});

const bootSchema = baseSchema.extend({
  ADMIN_PASSWORD_HASH: z
    .string()
    .regex(SCRYPT_HASH, 'ADMIN_PASSWORD_HASH must be scrypt:<salt>:<hash>'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
});

export type WhatsAppConfig =
  | {
      mode: 'cloud';
      token: string;
      phoneNumberId: string;
      templateName: string;
      templateLang: string;
      appSecret: string | null;
      verifyToken: string | null;
    }
  | { mode: 'manual' };

export type Config = {
  nodeEnv: 'development' | 'test' | 'production';
  databasePath: string;
  backupDir: string;
  publicBaseUrl: string;
  shopTimezone: string;
  shopCountryCallingCode: string;
  shopPhone: string | null;
  shopName: string;
  adminPasswordHash: string | null;
  sessionSecret: string | null;
  google: { serviceAccountJson: string; calendarId: string } | null;
  whatsapp: WhatsAppConfig;
  logLevel: 'error' | 'warn' | 'info';
};

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : 'env'}: ${issue.message}`)
    .join('; ');
}

function toConfig(data: z.infer<typeof baseSchema>): Config {
  let google: Config['google'] = null;
  if (data.GOOGLE_SERVICE_ACCOUNT_JSON && data.GOOGLE_CALENDAR_ID) {
    google = {
      serviceAccountJson: data.GOOGLE_SERVICE_ACCOUNT_JSON,
      calendarId: data.GOOGLE_CALENDAR_ID,
    };
  }

  let whatsapp: WhatsAppConfig = { mode: 'manual' };
  if (data.WHATSAPP_TOKEN && data.WHATSAPP_PHONE_NUMBER_ID) {
    whatsapp = {
      mode: 'cloud',
      token: data.WHATSAPP_TOKEN,
      phoneNumberId: data.WHATSAPP_PHONE_NUMBER_ID,
      templateName: data.WHATSAPP_TEMPLATE_NAME,
      templateLang: data.WHATSAPP_TEMPLATE_LANG,
      appSecret: data.WHATSAPP_APP_SECRET ?? null,
      verifyToken: data.WHATSAPP_VERIFY_TOKEN ?? null,
    };
  }

  if (
    (data.GOOGLE_SERVICE_ACCOUNT_JSON && !data.GOOGLE_CALENDAR_ID) ||
    (!data.GOOGLE_SERVICE_ACCOUNT_JSON && data.GOOGLE_CALENDAR_ID)
  ) {
    throw new Error(
      'Config error: GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_CALENDAR_ID must be set together',
    );
  }

  return {
    nodeEnv: data.NODE_ENV,
    databasePath: data.DATABASE_PATH,
    backupDir: data.BACKUP_DIR,
    publicBaseUrl: data.PUBLIC_BASE_URL.replace(/\/$/, ''),
    shopTimezone: data.SHOP_TIMEZONE,
    shopCountryCallingCode: data.SHOP_COUNTRY_CALLING_CODE,
    shopPhone: data.SHOP_PHONE ?? null,
    shopName: data.SHOP_NAME,
    adminPasswordHash: data.ADMIN_PASSWORD_HASH ?? null,
    sessionSecret: data.SESSION_SECRET ?? null,
    google,
    whatsapp,
    logLevel: data.LOG_LEVEL,
  };
}

export type Env = Record<string, string | undefined>;

/**
 * Parses and validates the environment. `requireSecrets` is used at server boot so a
 * misconfigured deployment fails fast instead of serving broken pages.
 */
export function loadConfig(
  env: Env = process.env,
  options: { requireSecrets?: boolean } = {},
): Config {
  const schema = options.requireSecrets ? bootSchema : baseSchema;
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(`Config error: ${formatIssues(result.error)}`);
  }
  return toConfig(result.data);
}

let cached: Config | null = null;

export function getConfig(): Config {
  if (!cached) {
    cached = loadConfig(process.env, {
      requireSecrets: process.env.NEXT_PHASE !== 'phase-production-build',
    });
  }
  return cached;
}

export function resetConfigForTests(): void {
  cached = null;
}
