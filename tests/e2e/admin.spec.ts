import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { E2E_EMAIL, E2E_PASSWORD } from './support';

async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    serious.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

const pages = (locale: 'fr' | 'ar-TN') =>
  locale === 'fr'
    ? [
        { path: '/admin', heading: 'Agenda' },
        { path: '/admin/add', heading: 'Ajouter' },
        { path: '/admin/shop', heading: 'Mon salon' },
        { path: '/admin/services', heading: 'Prestations' },
        { path: '/admin/hours', heading: 'Horaires' },
        { path: '/admin/settings', heading: 'Réglages' },
      ]
    : [
        { path: '/admin', heading: 'الرونديفوات' },
        { path: '/admin/add', heading: 'زيد رونديفو' },
        { path: '/admin/shop', heading: 'الصالون متاعي' },
        { path: '/admin/services', heading: 'الخدمات' },
        { path: '/admin/hours', heading: 'أوقات الخدمة' },
        { path: '/admin/settings', heading: 'الإعدادات' },
      ];

test('G7: the dashboard returns 401 without a session', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  const response = await page.goto('/fr/admin');
  expect(response?.status()).toBe(401);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accès réservé');
  await expectNoSeriousA11yViolations(page);
  await context.close();
});

test('login rejects a wrong password', async ({ browser }) => {
  test.skip(test.info().project.name !== 'mobile-360', 'one project is enough');
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto('/fr/admin/login');
  await expectNoSeriousA11yViolations(page);
  await page.locator('#email').fill(E2E_EMAIL);
  await page.locator('#password').fill(`${E2E_PASSWORD}-wrong`);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByText('Mot de passe incorrect.', { exact: true })).toBeVisible();
  await context.close();
});

for (const locale of ['fr', 'ar-TN'] as const) {
  test(`admin pages render in ${locale}`, async ({ page }) => {
    for (const item of pages(locale)) {
      await page.goto(`/${locale}${item.path}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(item.heading);
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        locale.startsWith('ar') ? 'rtl' : 'ltr',
      );
      if (item.path === '/admin') {
        await expect(page.getByText('Sync Test').first()).toBeVisible();
      }
      await expectNoSeriousA11yViolations(page);
    }
  });
}

test('manual walk-in: create from Add tab and cancel from Today', async ({ page }) => {
  const stamp = Date.now();
  const name = `Walk-in ${stamp}`;
  const phone = `+216${String(stamp).slice(-8)}`;

  await page.goto('/fr/admin/add');
  await page.getByTestId('day-chip').nth(1).click();
  await page.getByTestId('slot-chip').first().click();
  await page.locator('#walkin-name').fill(name);
  await page.locator('#walkin-phone').fill(phone);
  await page.getByRole('button', { name: 'Créer le rendez-vous' }).click();
  await expect(page.getByText('Rendez-vous créé.')).toBeVisible();

  const card = page.getByTestId('agenda-item').filter({ hasText: name });
  await expect(card).toHaveCount(1);
  await card.getByText('Annuler', { exact: true }).click();
  await card.getByRole('button', { name: 'Confirmer l’annulation' }).click();
  await expect(page.getByText('Rendez-vous annulé.')).toBeVisible();
  await expect(
    page.getByTestId('agenda-item').filter({ hasText: name }).getByText('Annulé'),
  ).toBeVisible();
});

test('services, closures and settings can be edited', async ({ page }) => {
  const stamp = Date.now();
  const serviceName = `Service ${stamp}`;

  await page.goto('/fr/admin/services');
  const newService = page.locator('section[aria-labelledby="new-service-title"]');
  await newService.locator('#new-name-fr').fill(serviceName);
  await newService.locator('#new-name-ar').fill('خدمة تجريبية');
  await newService.locator('#new-minutes').fill('15');
  await newService.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Prestation enregistrée.')).toBeVisible();

  const serviceItem = page.locator('section[aria-labelledby="service-list-title"] li').last();
  await serviceItem.getByText('Supprimer', { exact: true }).click();
  await serviceItem.getByRole('button', { name: 'Supprimer la prestation' }).click();
  await expect(page.getByText('Prestation supprimée.')).toBeVisible();

  await page.goto('/fr/admin/hours');
  const closureDate = new Date(Date.now() + 50 * 86_400_000).toISOString().slice(0, 10);
  await page.locator('#closure-date').fill(closureDate);
  await page.locator('#closure-note').fill(`Fermeture ${stamp}`);
  await page.getByRole('button', { name: 'Ajouter une fermeture' }).click();
  await expect(page.getByText('Fermeture ajoutée.')).toBeVisible();

  const closureItem = page.locator('li').filter({ hasText: `Fermeture ${stamp}` });
  await closureItem.getByRole('button', { name: 'Retirer' }).click();
  await expect(page.getByText('Fermeture retirée.')).toBeVisible();

  await page.goto('/fr/admin/settings');
  await page.locator('#setting-bufferMinutes').fill('6');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Réglages enregistrés.')).toBeVisible();
  await expect(page.locator('#setting-bufferMinutes')).toHaveValue('6');
  await page.locator('#setting-bufferMinutes').fill('5');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('#setting-bufferMinutes')).toHaveValue('5');
});
