import { z } from 'zod';

export const E164 = /^\+[1-9]\d{7,14}$/;

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'barber';
}

const emailField = z.email('must be a valid email address');
const passwordField = z.string().min(8, 'must be at least 8 characters');

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_PATH: z.string().min(1).default('.data/barber.db'),
  BACKUP_DIR: z.string().min(1).default('backups'),
  PUBLIC_BASE_URL: z.url().default('http://localhost:3000'),
  SHOP_SLUG: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'SHOP_SLUG must be lowercase words joined by hyphens')
    .optional(),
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
  INITIAL_ADMIN_EMAIL: emailField.optional(),
  INITIAL_ADMIN_PASSWORD: passwordField.optional(),
  SUPER_ADMIN_EMAIL: emailField.optional(),
  SUPER_ADMIN_PASSWORD: passwordField.optional(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters').optional(),
  SHOW_DESIGN: z.string().optional(),
  LOG_LEVEL: z.enum(['error', 'warn', 'info']).default('info'),
});

const bootSchema = baseSchema.extend({
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
});

export type SeedAdmin = { email: string; password: string };

export type Config = {
  nodeEnv: 'development' | 'test' | 'production';
  databasePath: string;
  backupDir: string;
  publicBaseUrl: string;
  shopSlug: string;
  shopTimezone: string;
  shopCountryCallingCode: string;
  shopPhone: string | null;
  shopName: string;
  initialAdmin: SeedAdmin | null;
  superAdmin: SeedAdmin | null;
  sessionSecret: string | null;
  showDesign: boolean;
  logLevel: 'error' | 'warn' | 'info';
};

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : 'env'}: ${issue.message}`)
    .join('; ');
}

function pair(
  email: string | undefined,
  password: string | undefined,
  names: [string, string],
): SeedAdmin | null {
  if (Boolean(email) !== Boolean(password)) {
    throw new Error(`Config error: ${names[0]} and ${names[1]} must be set together`);
  }
  return email && password ? { email: email.toLowerCase(), password } : null;
}

function toConfig(data: z.infer<typeof baseSchema>): Config {
  return {
    nodeEnv: data.NODE_ENV,
    databasePath: data.DATABASE_PATH,
    backupDir: data.BACKUP_DIR,
    publicBaseUrl: data.PUBLIC_BASE_URL.replace(/\/$/, ''),
    shopSlug: data.SHOP_SLUG ?? slugify(data.SHOP_NAME),
    shopTimezone: data.SHOP_TIMEZONE,
    shopCountryCallingCode: data.SHOP_COUNTRY_CALLING_CODE,
    shopPhone: data.SHOP_PHONE ?? null,
    shopName: data.SHOP_NAME,
    initialAdmin: pair(data.INITIAL_ADMIN_EMAIL, data.INITIAL_ADMIN_PASSWORD, [
      'INITIAL_ADMIN_EMAIL',
      'INITIAL_ADMIN_PASSWORD',
    ]),
    superAdmin: pair(data.SUPER_ADMIN_EMAIL, data.SUPER_ADMIN_PASSWORD, [
      'SUPER_ADMIN_EMAIL',
      'SUPER_ADMIN_PASSWORD',
    ]),
    sessionSecret: data.SESSION_SECRET ?? null,
    showDesign: data.SHOW_DESIGN === '1',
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
