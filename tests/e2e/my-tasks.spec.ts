import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('requirements assigned to me show on My tasks next to manual tasks', async ({ page }) => {
  await signIn(page, 'owner@example.com');
  await page.goto('/clients');
  await page.getByLabel('Name', { exact: true }).fill('Task Co');
  await page.getByLabel('Short code').fill('tsk');
  await page.getByRole('button', { name: 'Create client' }).click();
  await page.getByLabel('Framework').selectOption({ label: 'KSIA Level 3 V2' });
  await page.locator('#ename').fill('Level 3');
  await page.getByRole('button', { name: 'Create engagement' }).click();
  await page.getByRole('link', { name: 'Tracker' }).click();
  await page.getByRole('link', { name: 'Risk Assessment Methodology' }).click();
  const drawer = page.getByRole('complementary', { name: 'Item details' });
  const assignee = drawer.getByLabel('Assignee (our team)');
  await assignee.selectOption({ index: 1 });
  await drawer.getByLabel('Due date', { exact: true }).fill('2027-02-01');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByLabel('Assignee (our team)')).not.toHaveValue('');

  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Risk Assessment Methodology' })).toBeVisible();
  await expect(page.getByText(/Requirement · 2\.1/)).toBeVisible();
  await page.getByRole('link', { name: 'Risk Assessment Methodology' }).click();
  await expect(page.getByRole('complementary', { name: 'Item details' })).toBeVisible();
});
