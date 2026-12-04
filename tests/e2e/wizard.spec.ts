import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('new engagement wizard creates client, plan and locks the baseline', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, 'owner@example.com');
  await page.goto('/engagements/new');
  await page.waitForLoadState('networkidle');
  const newClient = page.getByLabel('New client');
  if (await newClient.count()) await newClient.check();
  await page.getByLabel('Client name').fill(`Wizard Bank ${Date.now() % 100000}`);
  await page.getByLabel('Short code').fill(`W${Date.now() % 10000}`);
  await page.getByLabel('Engagement name').fill('Level 3 – 2027');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByLabel('Start date')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Tick what does not apply')).toBeVisible();
  await page.getByLabel(/No in-house software development/).check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Create and preview the plan' }).click();
  await expect(page.getByText('What this plan promises')).toBeVisible();
  await expect(page.getByText('Critical path')).toBeVisible();
  await page.getByRole('button', { name: 'Lock baseline and set due dates' }).click();
  await expect(page.getByText(/Baseline locked and due dates set/)).toBeVisible();
});
