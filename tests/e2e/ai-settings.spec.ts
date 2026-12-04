import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('AI settings: save an encrypted key and run a connection test', async ({ page }) => {
  await signIn(page, 'owner@example.com');
  await page.goto('/admin/ai');
  await expect(page.getByRole('heading', { name: 'AI settings' })).toBeVisible();
  await page.getByLabel('Region').fill('me-riyadh-1');
  await page.getByLabel('Model or dedicated endpoint ID').fill('cohere.command-a-03-2025');
  await page.getByLabel('API key').fill('sk-e2e-not-a-real-key-9876');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings saved. Run a connection test.')).toBeVisible();
  await expect(page.getByLabel('API key')).toHaveAttribute('placeholder', /ending in 9876/);
  await page.getByRole('button', { name: 'Test connection' }).click();
  // Fake key: Oracle rejects it, or the sandbox has no route. Either way a clear result is shown and the key is not.
  const result = page.getByText(/^(Success|Failed) ·/);
  await expect(result).toBeVisible();
  await expect(page.locator('body')).not.toContainText('sk-e2e-not-a-real-key');
});
