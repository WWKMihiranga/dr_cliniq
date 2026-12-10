import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { totp } from '../../src/server/auth/crypto';

const PASS = 'Synthetic-Pass-1!';
const code = (secret: string, bump = 0) => totp(secret, Math.floor(Date.now() / 30_000) + bump);

test('a person signs up, is approved, and everyone signs in as they would by hand', async ({ browser, page }) => {
  test.setTimeout(180_000);
  // Typed and clicked as a person would: no shortcuts through the database, except creating the platform admin.
  const id = randomUUID().slice(0, 8);
  const problems: string[] = [];
  const watch = (p: Page, who: string) => {
    p.on('pageerror', (e) => problems.push(`${who} pageerror: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 404') && problems.push(`${who} console: ${m.text()}`));
    p.on('response', (r) => r.status() >= 500 && problems.push(`${who} ${r.status()} ${r.url()}`));
    void p.addLocatorHandler(p.getByRole('dialog', { name: /Hi, I’m Pip/ }), (d) => d.getByRole('button', { name: 'Not now' }).click());
  };
  const signOut = async (p: Page) => {
    await p.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).first().click();
    await p.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  };
  watch(page, 'owner');

  // 1. Sign up from the home page; a weak password first, then only the password is fixed
  await page.goto('/');
  await page
    .getByRole('link', { name: /register/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/register/);
  await page.getByLabel('Clinic name').fill(`Real ${id}`);
  await page.getByLabel('Your full name').fill('Nimali Perera');
  await page.getByLabel('Mobile number').fill('077 123 4567');
  await page.getByLabel('Clinic address').fill('5 Lake Road, Colombo');
  await page.getByLabel('Email').fill(`  Owner_${id}@Example.com `);
  await page.getByLabel('Choose a password').fill('short');
  await page.getByLabel('I am allowed to register').check();
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText(/Use at least 10 characters/)).toBeVisible();
  await expect(page.getByLabel('I am allowed to register')).toBeChecked();
  await page.getByLabel('Choose a password').fill(PASS);
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('We have your request')).toBeVisible();

  // 2. Sign in before approval, then a wrong password
  await page.getByRole('link', { name: /Go to sign in/ }).click();
  await page.getByLabel('Email').fill(`owner_${id}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/waiting for approval/)).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('Wrong-Pass-1!');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/email or password is not right/)).toBeVisible();

  // 3. Admin: first sign-in sets up two-step (wrong code first), approves, signs out and back in
  execFileSync('npx', ['tsx', 'scripts/create-admin.ts'], {
    env: {
      ...process.env,
      OWNER_DATABASE_URL: process.env.TEST_OWNER_DATABASE_URL,
      ADMIN_NAME: 'Real Admin',
      ADMIN_EMAIL: `adm_${id}@example.com`,
      ADMIN_PASSWORD: PASS,
    },
  });
  const admin = await (await browser.newContext(test.info().project.use)).newPage();
  watch(admin, 'admin');
  await admin.goto('/admin/sign-in');
  await admin.getByLabel('Email').fill(`adm_${id}@example.com`);
  await admin.getByLabel('Password', { exact: true }).fill(PASS);
  await admin.getByRole('button', { name: 'Sign in' }).click();
  await expect(admin.getByRole('heading', { name: 'Set up two-step sign in' })).toBeVisible();
  await admin.getByText('Cannot scan it?').click();
  const adminKey = ((await admin.getByTestId('totp-secret').textContent()) ?? '').trim();
  await admin.getByLabel('6-digit code').fill('123456');
  await admin.getByRole('button', { name: 'Turn on' }).click();
  await expect(admin.getByText(/code is not right/)).toBeVisible();
  await admin.getByLabel('6-digit code').fill(code(adminKey));
  await admin.getByRole('button', { name: 'Turn on' }).click();
  await admin.getByRole('link', { name: 'I have saved them' }).click();
  await expect(admin).toHaveURL(/\/admin\/clinics/);
  const req = admin.getByRole('listitem').filter({ hasText: `Real ${id}` });
  await req.getByRole('button', { name: 'Approve' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(req).toBeHidden();
  await signOut(admin);
  await expect(admin).toHaveURL(/admin\/sign-in/);
  await admin.getByLabel('Email').fill(`adm_${id}@example.com`);
  await admin.getByLabel('Password', { exact: true }).fill(PASS);
  await admin.getByRole('button', { name: 'Sign in' }).click();
  await admin.getByLabel('Code', { exact: true }).fill(code(adminKey, 1));
  await admin.getByRole('button', { name: 'Continue' }).click();
  await expect(admin).toHaveURL(/\/admin\/clinics/);

  // 4. Owner (manager): must set up two-step
  await page.getByLabel('Password', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Set up two-step sign in' })).toBeVisible();
  await page.getByText('Cannot scan it?').click();
  const ownerKey = ((await page.getByTestId('totp-secret').textContent()) ?? '').trim();
  await page.getByLabel('6-digit code').fill(code(ownerKey));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('link', { name: 'I have saved them' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Nimali' })).toBeVisible();

  // 5. Receptionist: invited, joins, signs in without two-step
  await page.goto('/clinic/staff');
  await page.getByLabel('Their email').fill(`desk_${id}@example.com`);
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const link = new URL(((await page.getByTestId('invite-link').textContent()) ?? '').trim()).pathname;
  const desk = await (await browser.newContext(test.info().project.use)).newPage();
  watch(desk, 'desk');
  await desk.goto(link);
  await desk.getByLabel('Your full name').fill('Front Desk');
  await desk.getByLabel('Choose a password').fill(PASS);
  await desk.getByRole('button', { name: 'Create my account' }).click();
  await expect(desk.getByText('Your account is ready')).toBeVisible();
  await desk.getByLabel('Email').fill(`desk_${id}@example.com`);
  await desk.getByLabel('Password', { exact: true }).fill(PASS);
  await desk.getByRole('button', { name: 'Sign in' }).click();
  await expect(desk.getByRole('heading', { name: 'Hello, Front' })).toBeVisible();

  // 6. Manager out and back in: wrong code, then right code
  await signOut(page);
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel('Email').fill(`owner_${id}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Code', { exact: true }).fill('000000');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/code is not right/)).toBeVisible();
  await page.getByLabel('Code', { exact: true }).fill(code(ownerKey, 1));
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Nimali' })).toBeVisible();

  // 7. Signed-out visitor
  const s = await (await browser.newContext(test.info().project.use)).newPage();
  watch(s, 'stranger');
  await s.goto('/clinic/patients');
  await expect(s).toHaveURL(/\/sign-in/);
  await s.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(s).toHaveURL(/\/forgot/);
  await s.goto('/sign-in?idle=1');
  await expect(s.getByText(/signed out after 30 minutes/)).toBeVisible();
  await s.goto('/admin/sign-in?idle=1');
  await expect(s.getByText(/signed out after 15 minutes/)).toBeVisible();

  expect(problems).toEqual([]);
});
