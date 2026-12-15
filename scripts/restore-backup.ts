import { restoreBackup } from '@/lib/maintenance';
import { loadEnv } from './env';

loadEnv();

const source = process.argv[2];
const target = process.env.DATABASE_PATH ?? '.data/barber.db';
if (!source) {
  process.stderr.write('Usage: npm run backup:restore -- <backup.db>\n');
  process.exit(1);
}

const result = restoreBackup(source, target);
if (!result.ok) {
  process.stderr.write(`${result.error}\n`);
  process.exit(1);
}
process.stdout.write(
  `Base restaurée dans ${result.target}. Redémarrez le service (systemctl restart barber).\n`,
);
