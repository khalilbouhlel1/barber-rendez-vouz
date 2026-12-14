import pino from 'pino';

const level =
  process.env.LOG_LEVEL === 'error' || process.env.LOG_LEVEL === 'warn'
    ? process.env.LOG_LEVEL
    : 'info';

export const logger = pino(
  {
    level,
    base: { app: 'barber' },
    redact: {
      paths: ['*.clientPhone', '*.phone', '*.authorization', '*.token', '*.private_key'],
      censor: '[redacted]',
    },
  },
  pino.transport({
    target: 'pino/file',
    options: { destination: 1 },
  }),
);

/** Keeps only the last three digits so support can match a number without exposing it. */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  return digits.length <= 3 ? '***' : `***${digits.slice(-3)}`;
}

export function describeError(error: unknown): { message: string; name?: string } {
  if (error instanceof Error) return { message: error.message, name: error.name };
  return { message: String(error) };
}
