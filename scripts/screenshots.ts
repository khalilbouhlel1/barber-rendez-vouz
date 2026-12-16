import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from '@playwright/test';

const base = process.env.SCREENSHOT_BASE_URL ?? 'http://localhost:3200';
const password = process.env.SCREENSHOT_PASSWORD ?? 'barber-dev-pass';
const outRoot = path.join('test-results', 'screenshots');
const authFile = path.join('.data', 'screenshot-auth.json');
const locales = ['fr', 'ar'] as const;
const themes = ['light', 'dark'] as const;
const viewports = [
  { name: '360', width: 360, height: 800 },
  { name: '1280', width: 1280, height: 800 },
];

const browser = await chromium.launch({ channel: 'chrome' });
let count = 0;

// One login for the whole run (login is rate limited).
const loginContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
const loginPage = await loginContext.newPage();
await loginPage.goto(`${base}/fr/admin/login`);
await loginPage.locator('#password').fill(password);
await loginPage.getByRole('button', { name: /Se connecter|دخول/ }).click();
await loginPage.waitForURL('**/fr/admin');
await loginContext.storageState({ path: authFile });
await loginContext.close();

async function capture(page: Page, directory: string, name: string): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: path.join(directory, `${name}.png`), fullPage: true });
  count += 1;
}

for (const locale of locales) {
  for (const theme of themes) {
    for (const viewport of viewports) {
      const directory = path.join(outRoot, `${locale}-${theme}-${viewport.name}`);
      mkdirSync(directory, { recursive: true });
      const contextOptions = {
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: theme,
        locale: locale === 'ar' ? 'ar-TN' : 'fr-TN',
      } as const;

      const publicContext = await browser.newContext(contextOptions);
      const publicPage = await publicContext.newPage();
      for (const [name, url] of [
        ['home', `/${locale}`],
        ['book', `/${locale}/book`],
        ['privacy', `/${locale}/privacy`],
        ['login', `/${locale}/admin/login`],
      ] as const) {
        await publicPage.goto(base + url);
        await capture(publicPage, directory, name);
      }
      await publicPage.goto(`${base}/${locale}/book`);
      await publicPage
        .getByRole('link', { name: /Coupe homme|حلاقة رجالية/ })
        .first()
        .click();
      await publicPage.getByTestId('day-chip').nth(1).click();
      await capture(publicPage, directory, 'book-day');
      await publicPage.getByTestId('slot-chip').first().click();
      await capture(publicPage, directory, 'book-details');
      await publicContext.close();

      const adminContext = await browser.newContext({ ...contextOptions, storageState: authFile });
      const adminPage = await adminContext.newPage();
      for (const [name, url] of [
        ['admin-today', `/${locale}/admin`],
        ['admin-calendar', `/${locale}/admin/calendar`],
        ['admin-settings', `/${locale}/admin/settings`],
        ['admin-services', `/${locale}/admin/services`],
        ['admin-hours', `/${locale}/admin/hours`],
        ['design', `/${locale}/design`],
      ] as const) {
        await adminPage.goto(base + url);
        await capture(adminPage, directory, name);
      }
      await adminContext.close();
      process.stdout.write(`captured ${locale}/${theme}/${viewport.name}\n`);
    }
  }
}

await browser.close();
process.stdout.write(`${count} screenshots in ${outRoot}\n`);
