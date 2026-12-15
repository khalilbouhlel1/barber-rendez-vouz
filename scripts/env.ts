import { config } from 'dotenv';

/** Loads .env.local first, then .env without overriding already-set values. */
export function loadEnv(): void {
  config({ path: '.env.local', quiet: true });
  config({ path: '.env', quiet: true });
}
