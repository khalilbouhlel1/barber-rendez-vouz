import { mkdirSync } from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { loadEnv } from './env';

loadEnv();

const url = process.argv[2] ?? process.env.PUBLIC_BASE_URL ?? 'http://localhost:3000';
const outDir = path.join(process.cwd(), 'public', 'qr');
mkdirSync(outDir, { recursive: true });

const options = { errorCorrectionLevel: 'M' as const, margin: 2, width: 1024 };
await QRCode.toFile(path.join(outDir, 'booking.svg'), url, { ...options, type: 'svg' });
await QRCode.toFile(path.join(outDir, 'booking.png'), url, { ...options, type: 'png' });

process.stdout.write(`QR codes written to ${outDir} for ${url}\n`);
