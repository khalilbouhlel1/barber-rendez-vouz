import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const LOCALES = ['fr', 'ar-TN'] as const;
type Locale = (typeof LOCALES)[number];

const text = {
  fr: {
    homeCta: 'Prendre rendez-vous',
    confirm: 'Confirmer le rendez-vous',
    confirmedTitle: 'Rendez-vous confirmé',
    cancel: 'Annuler ce rendez-vous',
    cancelledTitle: 'Rendez-vous annulé',
    service: 'Coupe homme',
    privacy: 'Confidentialité',
  },
  'ar-TN': {
    homeCta: 'احجز رونديفو',
    confirm: 'أكّد الرونديفو',
    confirmedTitle: 'يعيشك! الرونديفو متاعك تأكّد ✓',
    cancel: 'إلغي الرونديفو',
    cancelledTitle: 'الرونديفو تلغى',
    service: 'حلاقة رجالية',
    privacy: 'الخصوصية',
  },
} as const;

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
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        html: node.html,
        summary: node.failureSummary,
      })),
    })),
  ).toEqual([]);
}

async function openHome(page: Page, locale: Locale): Promise<void> {
  await page.goto(`/${locale}`);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute(
    'dir',
    locale.startsWith('ar') ? 'rtl' : 'ltr',
  );
}

for (const locale of LOCALES) {
  test.describe(`public flow (${locale})`, () => {
    test('books a slot, shows the confirmation and cancels once', async ({ page }) => {
      const copy = text[locale];
      await openHome(page, locale);
      await expectNoSeriousA11yViolations(page);

      await page.getByRole('link', { name: copy.homeCta }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/b/barber`));
      await expectNoSeriousA11yViolations(page);

      await page.getByTestId('day-chip').nth(1).click();
      await page.getByTestId('slot-chip').first().click();

      await page.locator('#clientName').fill(`E2E ${locale}`);
      await page.locator('#clientPhone').fill(`+216${String(Date.now()).slice(-8)}`);
      await expectNoSeriousA11yViolations(page);

      await page.getByRole('button', { name: copy.confirm }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/b/barber/booking/[^/]+$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.confirmedTitle);
      await expectNoSeriousA11yViolations(page);

      await page.getByRole('link', { name: copy.cancel }).click();
      await expect(page.getByRole('button', { name: copy.cancel })).toBeVisible();
      await page.getByRole('button', { name: copy.cancel }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.cancelledTitle);
      await expect(page.getByRole('button', { name: copy.cancel })).toHaveCount(0);
      await expectNoSeriousA11yViolations(page);
    });

    test('unknown cancel token is a 404 without leaked data', async ({ page }) => {
      const response = await page.goto(`/${locale}/b/barber/booking/unknown-token-e2e`);
      expect(response?.status()).toBe(404);
      await expect(page.getByText('E2E fr')).toHaveCount(0);
      await expect(page.getByText('E2E ar-TN')).toHaveCount(0);
      await expect(page.getByText('Client Test')).toHaveCount(0);
      await expect(page.getByRole('button', { name: text[locale].cancel })).toHaveCount(0);
      await expectNoSeriousA11yViolations(page);
    });

    test('privacy page is accessible', async ({ page }) => {
      await page.goto(`/${locale}/privacy`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text[locale].privacy);
      await expectNoSeriousA11yViolations(page);
    });
  });
}
