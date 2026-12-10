import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { check, openClinic, signIn, watch } from './helpers';

// Plain Playwright test on purpose: here Pip is not skipped.
test('Pip welcomes once, the guide opens any time, and the manual and tour work for the job', async ({ browser, page }) => {
  test.setTimeout(120_000);
  const id = randomUUID().slice(0, 8);
  const errors: string[] = [];
  watch(page, errors);
  const admin = await openClinic(browser, id);
  await signIn(page, `mgr_${id}@example.com`);

  // The welcome, once
  const hello = page.getByRole('dialog', { name: /Hi, I’m Pip/ });
  await expect(hello).toBeVisible();
  await check(page, 'guide-welcome');
  // The answer is saved in the background; wait for it before reloading, which would cut it off.
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && Boolean(r.request().headers()['next-action']));
  await hello.getByRole('button', { name: 'Not now' }).click();
  await expect(hello).toBeHidden();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await page.getByRole('heading', { name: 'Hello, Ishara' }).waitFor();
  await expect(hello).toBeHidden();

  // The Guide list: in the sidebar on big screens, in the top bar on a phone
  const guide = page.locator('[data-tour="guide"]:visible');
  await guide.click();
  const menu = page.getByRole('dialog', { name: 'Guide' });
  await expect(menu.getByText('Your team')).toBeVisible();
  await check(page, 'guide-menu');

  // One section, left with Escape
  await menu.getByRole('button', { name: /Getting around/ }).click();
  const tour = page.locator('dialog.tour');
  await expect(tour.getByRole('heading', { name: 'Your menu' })).toBeVisible();
  await expect(page.locator('.tour-spot')).toBeVisible();
  await check(page, 'guide-tour');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour.getByRole('heading', { name: 'Your clinic' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tour).toBeHidden();

  // The whole tour, skipped
  await guide.click();
  await menu.getByRole('button', { name: 'Take the tour' }).click();
  await expect(tour.getByRole('heading', { name: 'Your menu' })).toBeVisible();
  await tour.getByRole('button', { name: /^Skip/ }).click();
  await expect(tour).toBeHidden();

  // The manual: only this job's pages, searchable, each with its part of the tour
  await page.goto('/clinic/guide');
  await expect(page.getByRole('link', { name: /Doctors and their hours/ })).toBeVisible();
  await check(page, 'guide-manual');
  await page.getByRole('searchbox', { name: 'Search the guide' }).fill('refund');
  await expect(page.getByRole('link', { name: /Bills, payments and refunds/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Doctors and their hours/ })).toBeHidden();
  await page.getByRole('link', { name: /Bills, payments and refunds/ }).click();
  await expect(page.getByRole('heading', { name: 'Bills, payments and refunds' })).toBeVisible();
  await check(page, 'guide-article');
  await page.getByRole('button', { name: 'Show me with Pip' }).click();
  await expect(tour.getByRole('heading', { name: 'Every bill' })).toBeVisible();
  await expect(page).toHaveURL(/\/clinic\/bills$/);
  await page.keyboard.press('Escape');
  // A missing page is a real 404, which the browser also logs.
  expect((await page.goto('/clinic/guide/no-such-page'))?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'We could not find that page' })).toBeVisible();
  await expect(page).toHaveTitle('Not found | Dr Cliniq');
  await expect.poll(() => errors.findIndex((e) => e.includes('status of 404'))).toBeGreaterThanOrEqual(0);
  errors.splice(
    errors.findIndex((e) => e.includes('status of 404')),
    1,
  );
  await page.goto('/print/guide');
  await expect(page.getByRole('heading', { name: 'Dr Cliniq guide' })).toBeVisible();
  await check(page, 'guide-booklet');

  // The platform has its own guide
  await admin.goto('/admin/guide');
  await expect(admin.getByRole('link', { name: /Approving clinics/ })).toBeVisible();
  await expect(admin.getByRole('link', { name: /Book a patient/ })).toBeHidden();
  await check(admin, 'guide-admin-manual');

  expect(errors).toEqual([]);
});

test('the manual is for signed-in people only', async ({ page }) => {
  await page.goto('/clinic/guide');
  await expect(page).toHaveURL(/sign-in/);
  await page.goto('/print/guide');
  await expect(page).toHaveURL(/sign-in/);
});
