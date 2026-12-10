import { execFileSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { type Browser, type BrowserContext, test as base, expect, type Page } from '@playwright/test';
import { totp } from '../../src/server/auth/crypto';

export const PASS = 'Synthetic-Pass-1!';

/**
 * Pip greets everyone new to a portal. These flows are not about Pip, so whenever the welcome is in the way it is
 * answered "Not now", as a busy person would. The guide's own test uses Playwright's plain test and sees Pip.
 */
export const skipPip = (page: Page) =>
  page.addLocatorHandler(page.getByRole('dialog', { name: /Hi, I’m Pip/ }), (d) => d.getByRole('button', { name: 'Not now' }).click());
const quiet = (context: BrowserContext) => context.on('page', skipPip);
export const test = base.extend({
  context: async ({ context }, use) => {
    quiet(context);
    await use(context);
  },
});
/** A second person, in their own browser window. */
export async function newContext(browser: Browser) {
  const context = await browser.newContext(test.info().project.use);
  quiet(context);
  return context;
}

/** No sideways scroll, no accessibility problems; keeps a picture when SHOTS is set. */
export async function check(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} sideways scroll`).toBeLessThanOrEqual(0);
  const twice = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    return [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
  });
  expect(twice, `${name} ids used twice`).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`),
    name,
  ).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png`, fullPage: Boolean(process.env.FULL) });
}

export function watch(page: Page, errors: string[]) {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
}

/** Each manager's authenticator, and the last time step used, since a code works only once. */
const apps = new Map<string, { secret: string; step: number }>();
const nextCode = (app: { secret: string; step: number }) => {
  app.step = Math.max(Math.floor(Date.now() / 30_000), app.step + 1);
  return totp(app.secret, app.step);
};

/** Signs in; a manager sets up two-step sign in the first time, and types a code after that. */
export async function signIn(page: Page, email: string, path = '/sign-in') {
  await page.goto(path);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (path !== '/sign-in') return;
  const setUp = page.getByRole('heading', { name: 'Set up two-step sign in' });
  const enter = page.getByRole('heading', { name: 'Enter your code' });
  // One wait for whichever comes first. Waits left running would each try to answer Pip.
  // The clinic's main area means signed in; not "any alert", since the page announcer is one too.
  await setUp
    .or(enter)
    .or(page.locator('main#content'))
    .or(page.getByText(/not right|waiting for approval|Too many|not active/))
    .first()
    .waitFor()
    .catch(() => undefined);
  const done = (await setUp.isVisible()) ? 'set-up' : (await enter.isVisible()) ? 'enter' : 'other';
  if (done === 'set-up') {
    await page.getByText('Cannot scan it?').click();
    const app = { secret: ((await page.getByTestId('totp-secret').textContent()) ?? '').trim(), step: 0 };
    apps.set(email, app);
    await page.getByLabel('6-digit code').fill(nextCode(app));
    await page.getByRole('button', { name: 'Turn on' }).click();
    await page.getByRole('link', { name: 'I have saved them' }).click();
  } else if (done === 'enter') {
    const app = apps.get(email);
    if (!app) throw new Error(`No authenticator kept for ${email}`);
    await page.getByLabel('Code', { exact: true }).fill(nextCode(app));
    await page.getByRole('button', { name: 'Continue' }).click();
  }
}

export const newPage = async (browser: Browser) => (await newContext(browser)).newPage();

/** Registers and approves a clinic through the real screens. */
export async function openClinic(browser: Browser, id: string) {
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
  const page = await newPage(browser);
  await page.goto('/register');
  await page.getByLabel('Clinic name').fill(`Hill View ${id}`);
  await page.getByLabel('Your full name').fill('Ishara Perera');
  await page.getByLabel('Mobile number').fill('0771234567');
  await page.getByLabel('Clinic address').fill('12 Hill Road, Kandy');
  await page.getByLabel('Email').fill(`mgr_${id}@example.com`);
  await page.getByLabel('Choose a password').fill(PASS);
  await page.getByLabel('I am allowed to register').check();
  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByText('We have your request').waitFor();
  await signIn(page, `admin_${id}@example.com`, '/admin/sign-in');
  await page.getByText('Cannot scan it?').click();
  const secret = ((await page.getByTestId('totp-secret').textContent()) ?? '').trim();
  await page.getByLabel('6-digit code').fill(totp(secret, Math.floor(Date.now() / 30_000)));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('link', { name: 'I have saved them' }).click();
  const request = page.getByRole('listitem').filter({ hasText: `Hill View ${id}` });
  await request.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(request).toBeHidden();
  return page;
}
