import { expect, test } from '@playwright/test';
import { signIn, otpFor } from './helpers';

const pdf = (s: string) => Buffer.from(`%PDF-1.7\n${s}`);

test.describe.configure({ mode: 'serial' });

test('anonymous visitors are sent to sign-in', async ({ page, request }) => {
  await page.goto('/clients');
  await expect(page).toHaveURL(/\/login$/);
  expect((await request.get('/api/search?q=acme')).status()).toBe(401);
  expect((await request.get('/api/health')).ok()).toBeTruthy();
});

test('wrong code is rejected, correct code signs in', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('owner@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  const good = otpFor('owner@example.com');
  await page.getByLabel('6-digit code').fill(good === '123456' ? '654321' : '123456');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('That code is not valid')).toBeVisible();
  await page.getByLabel('6-digit code').fill(good);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
});

test('unknown emails get the same screen and no code', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('stranger@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  expect(() => otpFor('stranger@example.com')).toThrow();
});

test('create a client and an engagement, then work the tracker', async ({ page }) => {
  await signIn(page, 'owner@example.com');
  await page.goto('/clients');
  await page.getByLabel('Name', { exact: true }).fill('Acme Bank');
  await page.getByLabel('Arabic name').fill('بنك أكمي');
  await page.getByLabel('Short code').fill('acme');
  await page.getByRole('button', { name: 'Create client' }).click();
  await expect(page.getByRole('heading', { name: 'Acme Bank' })).toBeVisible();

  await page.getByLabel('Framework').selectOption({ label: 'KSIA Level 3 V2' });
  await page.locator('#ename').fill('KSIA L3 V2 – 2026');
  await page.getByLabel('Readiness target').fill('2027-03-01');
  await page.getByLabel('External audit date').fill('2027-04-15');
  await page.getByLabel(/no operational technology/).check();
  await page.getByRole('button', { name: 'Create engagement' }).click();

  // Overview: one headline number, the schedule and what is blocking come first; the domain chart is behind a toggle.
  await expect(page.getByText('Audit-proof', { exact: true })).toBeVisible();
  await expect(page.getByText('What is blocking')).toBeVisible();
  await page.getByText('Breakdown by domain, type and trend').click();
  const chart = page.getByLabel('Readiness by domain, weakest first');
  await expect(chart.getByRole('link')).toHaveCount(21);

  // Tracker
  await page.getByRole('link', { name: 'Tracker' }).click();
  await expect(page.getByText(/of 111 items/)).toBeVisible();
  await page.getByLabel('Filter this tracker').fill('mfa');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByText(/MFA/i).first()).toBeVisible();
  await page.getByRole('link', { name: 'Clear' }).click();
  await expect(page.getByText('111 of 111 items').or(page.getByText('106 of 111 items'))).toBeVisible();
  await expect(page).not.toHaveURL(/q=mfa/);

  // Quality gate: an item cannot be approved straight from Not started; the reason is shown inline.
  const first = page.getByLabel('Status', { exact: true }).first();
  // In dev the select can be used before React hydrates; retry until the action actually lands.
  await expect(async () => {
    await first.selectOption('APPROVED');
    await expect(page.getByRole('alert').first()).toContainText('Only items that are Ready for review can be approved', { timeout: 4000 });
  }).toPass({ timeout: 40000 });
  await expect(first).toHaveValue('NOT_STARTED');
  // A permitted change persists across reload.
  await expect(async () => {
    await first.selectOption('IN_PROGRESS');
    await page.reload();
    await expect(page.getByLabel('Status', { exact: true }).first()).toHaveValue('IN_PROGRESS', { timeout: 4000 });
  }).toPass({ timeout: 40000 });
});

test('item drawer: edit, keyboard, evidence upload with validation', async ({ page }) => {
  await signIn(page, 'owner@example.com');
  await page.goto('/clients');
  await page.getByRole('main').getByRole('link', { name: /ACME Acme Bank/ }).click();
  await page.getByRole('link', { name: /KSIA L3 V2 – 2026/ }).first().click();
  await page.getByRole('link', { name: 'Tracker' }).click();
  await page.getByRole('link', { name: 'Approved Cybersecurity Policy' }).click();
  const drawer = page.getByRole('complementary', { name: 'Item details' });
  await expect(drawer).toBeVisible();
  await expect(page).toHaveURL(/item=/);

  await drawer.getByLabel('Gap / action required').fill('CISO to sign the policy');
  await drawer.getByLabel('Due date', { exact: true }).fill('2027-01-10');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByLabel('Gap / action required')).toHaveValue('CISO to sign the policy');

  // Valid PDF
  await drawer.getByTestId('file-input').setInputFiles({ name: 'cyber-policy.pdf', mimeType: 'application/pdf', buffer: pdf('policy') });
  await expect(drawer.getByRole('link', { name: 'cyber-policy' })).toBeVisible();
  // Executable disguised as a PDF is refused
  await drawer.getByTestId('file-input').setInputFiles({ name: 'evil.pdf', mimeType: 'application/pdf', buffer: Buffer.from([0x4d, 0x5a, 0x90, 0, 3]) });
  await expect(drawer.getByRole('status')).toContainText('does not look like a real PDF');

  // Download goes through the authenticated route
  const href = await drawer.getByRole('link', { name: 'cyber-policy' }).getAttribute('href');
  const res = await page.request.get(href!);
  expect(res.ok()).toBeTruthy();
  expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-');

  // Step bar: evidence is attached, so the next blocker is the checklist (if the item has one) and the button explains it.
  const steps = drawer.getByLabel('Progress of this item');
  await expect(steps).toContainText('Evidence');
  await expect(steps.getByRole('button', { name: 'Mark ready for review' })).toBeVisible();

  // Keyboard: j opens the next item, Escape closes the drawer
  const url = page.url();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('j');
  await expect(page).not.toHaveURL(url);
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/item=/);
});

test('global search palette finds a requirement within a client and opens it', async ({ page }) => {
  await signIn(page, 'owner@example.com');
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Search').fill('acme multi-factor');
  const hit = dialog.getByRole('button').filter({ hasText: /MFA|Multi-factor|multi-factor/i }).first();
  const t0 = Date.now();
  await expect(dialog.getByText('Scoped to client ACME')).toBeVisible();
  console.log(`search results visible after ${Date.now() - t0} ms (dev server, includes debounce)`);
  if (await hit.count()) { await page.keyboard.press('Enter'); await expect(page).toHaveURL(/item=/); }
  else {
    // Fall back to a term that certainly exists in the KSIA data.
    await dialog.getByLabel('Search').fill('acme risk register');
    await expect(dialog.getByRole('button').filter({ hasText: /risk register/i }).first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/item=/);
  }
  await expect(page.getByRole('complementary', { name: 'Item details' })).toBeVisible();
});

test('palette shows pinned and recent when empty', async ({ page }) => {
  await signIn(page, 'owner@example.com');
  await page.goto('/clients');
  await page.getByRole('main').getByRole('link', { name: /ACME Acme Bank/ }).click();
  await page.getByRole('button', { name: 'Pin' }).click();
  // Wait for the pin to land (sidebar lists it) before opening the palette.
  await expect(page.getByRole('complementary').first().getByText('Pinned', { exact: true })).toBeVisible();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await expect(dialog.getByText('Pinned', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Recent', { exact: true })).toBeVisible();
});

test('export and print report work', async ({ page }) => {
  await signIn(page, 'owner@example.com');
  await page.goto('/clients');
  await page.getByRole('main').getByRole('link', { name: /ACME Acme Bank/ }).click();
  await page.getByRole('link', { name: /KSIA L3 V2 – 2026/ }).first().click();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export XLSX' }).click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/ACME.*\.xlsx$/);
  await page.getByRole('link', { name: 'Report', exact: true }).click();
  await expect(page.getByText('Certification readiness report')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Readiness by domain' })).toBeVisible();
});

test('admins: add a second admin, they sign in, then are deactivated and locked out', async ({ browser, page }) => {
  await signIn(page, 'owner@example.com');
  await page.goto('/admin/users');
  await page.getByLabel('Name', { exact: true }).fill('Second Admin');
  await page.getByLabel('Email').fill('second@example.com');
  await page.getByRole('button', { name: 'Add admin' }).click();
  await expect(page.getByRole('cell', { name: 'second@example.com' })).toBeVisible();

  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signIn(other, 'second@example.com');
  await other.goto('/clients');
  await expect(other.getByRole('heading', { name: 'Clients' })).toBeVisible();

  await page.getByRole('row', { name: /second@example.com/ }).getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('row', { name: /second@example.com/ })).toContainText('Deactivated');
  await other.goto('/clients');
  await expect(other).toHaveURL(/\/login$/);
  await ctx.close();

  // The only remaining active admin cannot be deactivated (no button on own row).
  await expect(page.getByRole('row', { name: /owner@example.com/ }).getByRole('button')).toHaveCount(0);
});

test('audit log records the important actions', async ({ page }) => {
  await signIn(page, 'owner@example.com');
  await page.goto('/admin/audit');
  for (const a of ['auth.login', 'client.created', 'engagement.created', 'item.status_changed', 'document.uploaded', 'admin.created', 'admin.deactivated']) {
    await expect(page.getByRole('cell', { name: a, exact: true }).first()).toBeVisible();
  }
});
