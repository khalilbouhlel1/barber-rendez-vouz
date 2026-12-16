import { expect, test as setup } from '@playwright/test';
import { AUTH_FILE, E2E_EMAIL, E2E_PASSWORD } from './support';

setup('authenticate as the barber', async ({ page }) => {
  await page.goto('/fr/admin/login');
  await page.locator('#email').fill(E2E_EMAIL);
  await page.locator('#password').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/fr\/admin$/);
  await page.context().storageState({ path: AUTH_FILE });
});
