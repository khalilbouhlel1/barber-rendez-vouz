import { loadEnv } from './env';

loadEnv();

const base = (process.argv[2] ?? process.env.PUBLIC_BASE_URL ?? 'http://localhost:3000').replace(
  /\/$/,
  '',
);
const total = Number(process.argv[3] ?? 100);
const concurrency = Number(process.argv[4] ?? 10);
const slug = process.env.SHOP_SLUG ?? 'barber';
const paths = ['/fr', '/ar-TN', `/fr/b/${slug}`, `/ar-TN/b/${slug}`, '/api/health'];

const latencies: number[] = [];
const statuses = new Map<string, number>();
let errors = 0;
let next = 0;

async function worker(): Promise<void> {
  while (next < total) {
    const index = next;
    next += 1;
    const started = performance.now();
    try {
      const response = await fetch(`${base}${paths[index % paths.length]}`, {
        redirect: 'manual',
      });
      const key = String(response.status);
      statuses.set(key, (statuses.get(key) ?? 0) + 1);
      latencies.push(performance.now() - started);
      if (response.status >= 500) errors += 1;
    } catch {
      errors += 1;
      latencies.push(performance.now() - started);
    }
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
latencies.sort((a, b) => a - b);
const percentile = (q: number): string =>
  (latencies[Math.min(latencies.length - 1, Math.floor(q * latencies.length))] ?? 0).toFixed(0);

process.stdout.write(
  `load-smoke requests=${latencies.length} errors=${errors} statuses=${JSON.stringify(Object.fromEntries(statuses))} p50=${percentile(0.5)}ms p95=${percentile(0.95)}ms\n`,
);
if (errors > 0) process.exitCode = 1;
