import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { totp } from '../../src/server/auth/crypto';
import { check, newContext, PASS, test } from './helpers';

test('a clinic registers, is approved, and builds its team', async ({ browser, page }) => {
  test.setTimeout(120_000);
  const id = randomUUID().slice(0, 8);
  const clinic = `Lake View ${id}`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  execFileSync('npx', ['tsx', 'scripts/create-admin.ts'], {
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      OWNER_DATABASE_URL: process.env.TEST_OWNER_DATABASE_URL,
      ADMIN_NAME: 'Platform Person',
      ADMIN_EMAIL: `admin_${id}@example.com`,
      ADMIN_PASSWORD: PASS,
    },
  });

  await page.goto('/');
  await page.waitForTimeout(2300);
  await check(page, 'home');
  for (const [name, heading] of [
    ['Privacy', 'Privacy notice'],
    ['Terms', 'Terms'],
  ] as const) {
    await page.goto('/');
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    await expect(page.getByText('This is a draft.')).toBeVisible();
    await check(page, `legal-${name.toLowerCase()}`);
    for (const a of await page.getByRole('navigation', { name: 'On this page' }).getByRole('link').all())
      await expect(page.locator((await a.getAttribute('href')) ?? '#missing')).toHaveCount(1);
  }
  await page.goto('/');
  await page.getByRole('link', { name: 'Register your clinic' }).first().click();
  await expect(page.getByRole('heading', { name: 'Register your clinic' })).toBeVisible();
  await check(page, 'register');
  await page.getByLabel('Clinic name').fill(clinic);
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Enter your full name')).toBeVisible();
  await expect(page.getByLabel('Clinic name')).toHaveValue(clinic);
  await check(page, 'register-errors');
  await page.getByLabel('Your full name').fill('Ishara Perera');
  await page.getByLabel('Mobile number').fill('077 123 4567');
  await page.getByLabel('Clinic address').fill('12 Lake Road, Kandy');
  await page.getByLabel('Email').fill(`mgr_${id}@example.com`);
  await page.getByLabel('Choose a password').fill(PASS);
  await page.getByLabel('I am allowed to register').check();
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('We have your request')).toBeVisible();
  await check(page, 'register-done');

  await page.goto('/sign-in');
  await check(page, 'sign-in');
  await page.getByLabel('Email').fill(`mgr_${id}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Waiting for approval is said only to someone who knows the password.
  await expect(page.getByText('still waiting for approval')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(`${PASS}x`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('not right')).toBeVisible();

  await page.goto('/admin/clinics');
  await expect(page).toHaveURL(/admin\/sign-in/);
  await page.getByLabel('Email').fill(`admin_${id}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Set up two-step sign in' })).toBeVisible();
  await page.goto('/admin/clinics');
  await expect(page).toHaveURL(/admin\/verify/);
  await page.getByText('Cannot scan it?').click();
  const secret = ((await page.getByTestId('totp-secret').textContent()) ?? '').trim();
  await check(page, 'two-step');
  await page.getByLabel('6-digit code').fill(totp(secret, Math.floor(Date.now() / 30_000)));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('Save your recovery codes')).toBeVisible();
  await expect(page.locator('ul.num li')).toHaveCount(8);
  await page.getByRole('link', { name: 'I have saved them' }).click();
  const request = page.getByRole('listitem').filter({ hasText: clinic });
  await expect(request).toBeVisible();
  await check(page, 'admin-requests');
  await request.getByRole('button', { name: 'Approve' }).click();
  await check(page, 'admin-approve');
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(request).toBeHidden();
  await page.getByRole('link', { name: 'Clinics', exact: true }).last().click();
  await page.goto('/admin/clinics?show=clinics');
  await expect(page.getByRole('listitem').filter({ hasText: clinic }).getByText('Active')).toBeVisible();
  await page.goto('/admin/lists');
  await page.getByLabel('Add a new one').fill(`Sports Medicine ${id}`);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(`Sports Medicine ${id} added.`)).toBeVisible();
  await check(page, 'admin-lists');

  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(`mgr_${id}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // A manager must set up two-step sign in before going further.
  await expect(page.getByRole('heading', { name: 'Set up two-step sign in' })).toBeVisible();
  await page.goto('/clinic/patients');
  await expect(page).toHaveURL(/\/verify$/);
  await check(page, 'manager-two-step');
  await page.getByText('Cannot scan it?').click();
  const managerKey = ((await page.getByTestId('totp-secret').textContent()) ?? '').trim();
  await page.getByLabel('6-digit code').fill(totp(managerKey, Math.floor(Date.now() / 30_000)));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('link', { name: 'I have saved them' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Ishara' })).toBeVisible();
  await check(page, 'clinic-home');
  const home = await page.request.get('/clinic');
  expect(home.headers()['cache-control']).toContain('no-store');
  const more = page.getByRole('button', { name: 'More' });
  if (await more.isVisible()) await more.click();
  await page.getByRole('link', { name: 'Staff', exact: true }).filter({ visible: true }).click();
  await page.getByLabel('Their email').fill(`desk_${id}@example.com`);
  await page.getByRole('main').getByText('Cashier', { exact: true }).click();
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const link = ((await page.getByTestId('invite-link').textContent()) ?? '').trim();
  await check(page, 'staff-invite');

  const other = await (await newContext(browser)).newPage();
  await other.goto(new URL(link).pathname);
  await check(other, 'join');
  await other.getByLabel('Your full name').fill('Nimal Silva');
  await other.getByLabel('Choose a password').fill(PASS);
  await other.getByRole('button', { name: 'Create my account' }).click();
  await expect(other.getByText('Your account is ready')).toBeVisible();
  await other.getByLabel('Email').fill(`desk_${id}@example.com`);
  await other.getByLabel('Password', { exact: true }).fill(PASS);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other.getByRole('heading', { name: 'Hello, Nimal' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Staff' })).toHaveCount(0);
  await other.goto('/clinic/staff');
  await expect(other).toHaveURL(/\/clinic$/);
  await other.goto('/clinic/account');
  await check(other, 'account');
  await other.goto(new URL(link).pathname);
  await expect(other.getByRole('heading', { name: 'This invitation has ended' })).toBeVisible();

  await page.goto('/clinic/staff');
  const person = page.getByRole('listitem').filter({ hasText: 'Nimal Silva' });
  await person.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(person.getByText('Removed')).toBeVisible();
  await other.goto('/clinic');
  await expect(other).toHaveURL(/sign-in/);
  expect(errors).toEqual([]);
});
