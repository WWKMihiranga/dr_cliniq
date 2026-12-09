import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { totp } from '../../src/server/auth/crypto';
import { check, newPage, openClinic, PASS, signIn, watch } from './helpers';

test('backups, the clinic’s own data, and getting back in', async ({ browser, page }) => {
  test.setTimeout(180_000);
  const id = randomUUID().slice(0, 8);
  const errors: string[] = [];
  watch(page, errors);
  const admin = await openClinic(browser, id);

  // Back up now, see it finish, download it only with the password
  await admin.goto('/admin/backups');
  await check(admin, 'p8-backups-start');
  const row = admin.getByRole('listitem').filter({ hasText: `Note ${id}` });
  // Only one is made at a time, and the other screen sizes are testing at the same moment.
  await expect(async () => {
    await admin.reload();
    if (await row.count()) return;
    await admin.getByLabel('Note (if any)').fill(`Note ${id}`, { timeout: 1500 });
    await admin.getByRole('button', { name: 'Back up now' }).click({ timeout: 1500 });
    await expect(row).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });
  await expect(row.getByText('Good', { exact: true })).toBeVisible({ timeout: 60_000 });
  await check(admin, 'p8-backups');
  await row.getByRole('button', { name: /^Download/ }).click();
  const ask = admin.getByRole('dialog');
  await ask.getByLabel('Your password').fill('wrong');
  await ask.getByRole('button', { name: 'Download' }).click();
  await expect(ask.getByText('That password is not right')).toBeVisible();
  await check(admin, 'p8-backup-password');
  const waiting = admin.waitForEvent('download');
  await ask.getByLabel('Your password').fill(PASS);
  await ask.getByRole('button', { name: 'Download' }).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toMatch(/^nirostiq-.*\.nqb$/);
  const bytes = readFileSync(await file.path());
  expect(bytes.subarray(0, 4).toString()).toBe('NQB1');
  expect(bytes.includes(Buffer.from(`Hill View ${id}`))).toBe(false);
  const href = new URL(file.url());
  expect((await admin.request.get(`${href.pathname}?pass=nonsense`)).status()).toBe(403);

  // The manager's own copy
  await signIn(page, `mgr_${id}@example.com`);
  await page.getByRole('heading', { name: 'Hello, Ishara' }).waitFor();
  await page.goto('/clinic/patients/new');
  await page.getByLabel('Full name').fill('Kumari Jayasinghe');
  await page.getByLabel('Phone', { exact: true }).fill('071 555 0617');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await page.getByRole('heading', { name: 'Kumari Jayasinghe' }).waitFor();
  await page.goto('/clinic/settings/backup');
  await check(page, 'p8-your-data');
  await page.getByRole('button', { name: 'Download' }).click();
  const save = page.waitForEvent('download');
  await page.getByRole('dialog').getByLabel('Your password').fill(PASS);
  await page.getByRole('dialog').getByRole('button', { name: 'Download' }).click();
  const zip = await save;
  expect(zip.suggestedFilename()).toMatch(/^hill-view-.*\.zip$/);
  const inside = unzipSync(new Uint8Array(readFileSync(await zip.path())));
  expect(new TextDecoder().decode(inside['patients.csv'])).toContain('Kumari Jayasinghe');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Earlier downloads' })).toBeVisible();
  // Another person's link, or the manager's link used by the platform, is refused
  expect((await page.request.get(`${href.pathname}${href.search}`, { maxRedirects: 0 })).status()).not.toBe(200);
  const own = new URL(zip.url());
  expect((await admin.request.get(`${own.pathname}${own.search}`, { maxRedirects: 0 })).status()).not.toBe(200);

  // A receptionist forgets the password; the manager makes a link
  await page.goto('/clinic/staff');
  await page.getByLabel('Their email').fill(`desk_${id}@example.com`);
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const invite = new URL(((await page.getByTestId('invite-link').textContent()) ?? '').trim()).pathname;
  const desk = await newPage(browser);
  watch(desk, errors);
  await desk.goto(invite);
  await desk.getByLabel('Your full name').fill('Front Desk');
  await desk.getByLabel('Choose a password').fill(PASS);
  await desk.getByRole('button', { name: 'Create my account' }).click();
  await desk.getByText('Your account is ready').waitFor();
  await signIn(desk, `desk_${id}@example.com`);
  await desk.getByRole('heading', { name: 'Hello' }).waitFor();
  for (const path of ['/clinic/settings/backup', '/clinic/settings/backup/file']) {
    await desk.goto(path);
    await expect(desk).toHaveURL(/\/clinic$/);
  }
  await page.reload();
  await page.getByText('Cannot sign in?').click();
  await page.getByRole('button', { name: 'New password link' }).click();
  await check(page, 'p8-staff-link');
  const reset = new URL(((await page.getByTestId('track-link').textContent()) ?? '').trim()).pathname;
  const other = await newPage(browser);
  watch(other, errors);
  await other.goto('/sign-in');
  await other.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(other.getByText('Ask your manager for a new password link')).toBeVisible();
  await check(other, 'p8-forgot');
  await other.goto(reset);
  await other.getByLabel('New password').fill('short');
  await other.getByRole('button', { name: 'Save password' }).click();
  await expect(other.getByText('Use at least 10 characters')).toBeVisible();
  await check(other, 'p8-reset');
  await other.getByLabel('New password').fill('Another-Pass-2!');
  await other.getByRole('button', { name: 'Save password' }).click();
  await expect(other.getByText('Your new password is saved')).toBeVisible();
  await other.goto(reset);
  await expect(other.getByRole('heading', { name: 'This link has ended' })).toBeVisible();
  // Signed out everywhere, and the old password is dead
  await desk.goto('/clinic');
  await expect(desk).toHaveURL(/sign-in/);
  await signIn(desk, `desk_${id}@example.com`);
  await expect(desk.getByText('not right')).toBeVisible();
  await other.goto('/sign-in');
  await other.getByLabel('Email').fill(`desk_${id}@example.com`);
  await other.getByLabel('Password', { exact: true }).fill('Another-Pass-2!');
  await other.getByRole('button', { name: 'Sign in' }).click();
  await other.getByRole('heading', { name: 'Hello' }).waitFor();

  // Changing it from My account
  await other.goto('/clinic/account');
  await other.getByLabel('Password now').fill('wrong');
  await other.getByLabel('New password').fill('Third-Pass-33!');
  await other.getByRole('button', { name: 'Change password' }).click();
  await expect(other.getByText('That password is not right')).toBeVisible();
  await other.getByLabel('Password now').fill('Another-Pass-2!');
  await other.getByLabel('New password').fill('Third-Pass-33!');
  await other.getByRole('button', { name: 'Change password' }).click();
  await expect(other.getByText('Your password was changed')).toBeVisible();
  await check(other, 'p8-account');

  // Two-step sign in: turning it off needs the password and a code
  await other.goto('/clinic/account?setup=1');
  await other.getByText('Cannot scan it?').click();
  const secret = ((await other.getByTestId('totp-secret').textContent()) ?? '').trim();
  await other.getByLabel('6-digit code').fill(totp(secret, Math.floor(Date.now() / 30_000)));
  await other.getByRole('button', { name: 'Turn on' }).click();
  const recovery = (
    (await other
      .getByRole('listitem')
      .filter({ hasText: /^[0-9a-f]{4}-/ })
      .first()
      .textContent()) ?? ''
  ).trim();
  await other.getByRole('link', { name: 'I have saved them' }).click();
  await other.getByLabel('Password', { exact: true }).fill('Third-Pass-33!');
  await other.getByLabel('Code').fill('000000');
  await other.getByRole('button', { name: 'Turn off' }).click();
  await expect(other.getByText('That code is not right')).toBeVisible();
  await other.getByLabel('Password', { exact: true }).fill('Third-Pass-33!');
  await other.getByLabel('Code').fill(recovery);
  await other.getByRole('button', { name: 'Turn off' }).click();
  await expect(other.getByRole('link', { name: 'Set up' })).toBeVisible();

  // Signing out asks first, and Cancel keeps you in
  const out = other.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).first();
  const leave = other.getByRole('dialog', { name: 'Are you sure you want to sign out?' });
  await out.click();
  await leave.getByRole('button', { name: 'Cancel' }).click();
  await expect(leave).toBeHidden();
  await expect(other).toHaveURL(/\/clinic\/account/);
  await out.click();
  await check(other, 'p8-sign-out');
  await leave.getByRole('button', { name: 'Sign out' }).click();
  await expect(other).toHaveURL(/sign-in/);

  // Lists can be renamed, but not to a name already there
  await admin.goto('/admin/lists');
  await admin.getByLabel('Add a new one').fill(`Speciality ${id}`);
  await admin.getByRole('button', { name: 'Add', exact: true }).click();
  await admin.getByRole('button', { name: `Rename Speciality ${id}` }).click();
  await admin.getByRole('dialog').getByLabel('Name').fill('Cardiology');
  await admin.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByText('This is already in the list')).toBeVisible();
  await admin.getByRole('dialog').getByLabel('Name').fill(`Renamed ${id}`);
  await admin.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('button', { name: `Rename Renamed ${id}` })).toBeVisible();
  await check(admin, 'p8-lists');

  // The platform can help a manager
  await admin.goto('/admin/clinics?show=clinics');
  await admin.getByRole('link', { name: `Hill View ${id}` }).click();
  await admin.getByRole('button', { name: 'New password link' }).click();
  await expect(admin.getByTestId('track-link')).toContainText('/reset/');
  await check(admin, 'p8-admin-clinic');
  expect(errors.filter((e) => !/403|404/.test(e))).toEqual([]);
});
