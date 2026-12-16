import { mkdirSync } from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { slugify } from '../src/lib/config';
import { loadEnv } from './env';

loadEnv();

const base = (process.env.PUBLIC_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const slug = process.env.SHOP_SLUG ?? slugify(process.env.SHOP_NAME ?? 'Barber');
const url = process.argv[2] ?? `${base}/b/${slug}`;
const outDir = path.join(process.cwd(), 'public', 'qr');
mkdirSync(outDir, { recursive: true });

const options = { errorCorrectionLevel: 'M' as const, margin: 2, width: 1024 };
await QRCode.toFile(path.join(outDir, 'booking.svg'), url, { ...options, type: 'svg' });
await QRCode.toFile(path.join(outDir, 'booking.png'), url, { ...options, type: 'png' });

process.stdout.write(`QR codes written to ${outDir} for ${url}\n`);
