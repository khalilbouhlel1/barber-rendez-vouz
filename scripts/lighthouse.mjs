import { writeFileSync } from 'node:fs';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';

const url = process.argv[2] ?? 'http://localhost:3000/fr/book';
const chrome = await chromeLauncher.launch({
  chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'],
});

try {
  const result = await lighthouse(url, {
    port: chrome.port,
    output: 'json',
    logLevel: 'error',
    formFactor: 'mobile',
    screenEmulation: {
      mobile: true,
      width: 360,
      height: 800,
      deviceScaleFactor: 2,
      disabled: false,
    },
    throttling: {
      rttMs: 150,
      throughputKbps: 1638.4,
      cpuSlowdownMultiplier: 4,
      requestLatencyMs: 562.5,
      downloadThroughputKbps: 1474.56,
      uploadThroughputKbps: 675,
    },
  });
  if (!result) throw new Error('Lighthouse returned no result');
  const { lhr, report } = result;
  writeFileSync('.data/lighthouse.json', report);

  const performance = Math.round(lhr.categories.performance.score * 100);
  const accessibility = Math.round(lhr.categories.accessibility.score * 100);
  process.stdout.write(
    `lighthouse ${url} performance=${performance} accessibility=${accessibility}\n`,
  );

  for (const ref of lhr.categories.accessibility.auditRefs) {
    const audit = lhr.audits[ref.id];
    if (audit && audit.score !== null && audit.score < 1) {
      process.stdout.write(`a11y FAIL ${ref.id}: ${audit.title}\n`);
    }
  }
  if (performance < 90) {
    for (const ref of lhr.categories.performance.auditRefs) {
      const audit = lhr.audits[ref.id];
      if (audit && audit.score !== null && audit.score < 0.9) {
        process.stdout.write(
          `perf LOW ${ref.id}: ${audit.title} (${audit.displayValue ?? audit.score})\n`,
        );
      }
    }
  }
  process.exitCode = performance >= 90 && accessibility === 100 ? 0 : 1;
} finally {
  await chrome.kill();
}
