import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const LOCALES = ['fr', 'ar'] as const;
type Locale = (typeof LOCALES)[number];

const text = {
  fr: {
    homeCta: 'Prendre rendez-vous',
    consent: 'J’accepte de recevoir un rappel WhatsApp 24 h avant mon rendez-vous.',
    confirm: 'Confirmer le rendez-vous',
    confirmedTitle: 'Rendez-vous confirmé',
    cancel: 'Annuler ce rendez-vous',
    cancelledTitle: 'Rendez-vous annulé',
    service: 'Coupe homme',
    privacy: 'Confidentialité',
  },
  ar: {
    homeCta: 'احجز موعدًا',
    consent: 'أوافق على استلام تذكير عبر واتساب قبل 24 ساعة من الموعد.',
    confirm: 'تأكيد الموعد',
    confirmedTitle: 'تم تأكيد الموعد',
    cancel: 'إلغاء هذا الموعد',
    cancelledTitle: 'تم إلغاء الموعد',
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
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

async function openHome(page: Page, locale: Locale): Promise<void> {
  await page.goto(`/${locale}`);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
}

for (const locale of LOCALES) {
  test.describe(`public flow (${locale})`, () => {
    test('books a slot, shows the confirmation and cancels once', async ({ page }) => {
      const copy = text[locale];
      await openHome(page, locale);
      await expectNoSeriousA11yViolations(page);

      await page.getByRole('link', { name: copy.homeCta }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/book`));
      await expectNoSeriousA11yViolations(page);

      await page.getByRole('link', { name: new RegExp(copy.service) }).click();
      await page.locator('section[aria-labelledby="step-date"] li a').nth(1).click();
      await page.locator('section[aria-labelledby="step-slot"] li a').first().click();

      await page.locator('#clientName').fill(`E2E ${locale}`);
      await page.locator('#clientPhone').fill(`+216${String(Date.now()).slice(-8)}`);
      await page.locator('#consent').check();
      await expectNoSeriousA11yViolations(page);

      await page.getByRole('button', { name: copy.confirm }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/booking/[^/]+$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.confirmedTitle);
      await expectNoSeriousA11yViolations(page);

      await page.getByRole('button', { name: copy.cancel }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.cancelledTitle);
      await expect(page.getByRole('button', { name: copy.cancel })).toHaveCount(0);
      await expectNoSeriousA11yViolations(page);
    });

    test('unknown cancel token is a 404 without leaked data', async ({ page }) => {
      const response = await page.goto(`/${locale}/booking/unknown-token-e2e`);
      expect(response?.status()).toBe(404);
      await expect(page.getByText('E2E fr')).toHaveCount(0);
      await expect(page.getByText('E2E ar')).toHaveCount(0);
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
