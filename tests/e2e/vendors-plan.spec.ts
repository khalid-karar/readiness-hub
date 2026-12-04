import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('set up a vendor, choose it for an engagement, and see the timeline update', async ({ page }) => {
  await signIn(page, 'owner@example.com');

  await page.goto('/admin/vendors');
  await page.getByLabel('Vendor name').fill('Riyadh Certification Co');
  await page.getByLabel('Contact person').fill('Sara');
  await page.getByRole('button', { name: 'Add vendor' }).click();
  await expect(page.getByText('Vendor added.')).toBeVisible();
  await page.getByLabel('Service').selectOption({ label: 'ISO/IEC 27001 certification body' });
  await page.getByLabel('Standard days').fill('45');
  await page.getByLabel('Fast-track days').fill('20');
  await page.getByRole('button', { name: 'Add or update service' }).click();
  await expect(page.getByText('Service saved.')).toBeVisible();

  await page.goto('/clients');
  await page.getByLabel('Name', { exact: true }).fill('VIP Holding');
  await page.getByLabel('Short code').fill('vip');
  await page.getByRole('button', { name: 'Create client' }).click();
  await page.getByLabel('Framework').selectOption({ label: 'KSIA Level 3 V2' });
  await page.locator('#ename').fill('Level 3 – VIP');
  await page.getByRole('button', { name: 'Create engagement' }).click();
  await page.getByRole('link', { name: 'Plan', exact: true }).click();

  const duration = page.getByText(/^\d+ days$/).first();
  const before = Number((await duration.textContent())!.split(' ')[0]);
  await page.getByLabel('Track').selectOption('FAST');
  await page.getByLabel('ISO/IEC 27001 certification body').selectOption({ label: 'Riyadh Certification Co — 45 d standard / 20 d fast' });
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Plan updated.')).toBeVisible();
  await expect(page.locator('div.text-2xl', { hasText: 'VIP fast track' })).toBeVisible();
  const after = Number((await page.getByText(/^\d+ days$/).first().textContent())!.split(' ')[0]);
  expect(after).toBeLessThan(before);
  await expect(page.getByRole('cell', { name: 'Riyadh Certification Co' })).toBeVisible();

  await page.getByRole('button', { name: 'Set item due dates from plan' }).click();
  await expect(page.getByText(/Due dates set on \d+ item/)).toBeVisible();
  await page.screenshot({ path: 'test-results/plan-tab.png', fullPage: true });
});
