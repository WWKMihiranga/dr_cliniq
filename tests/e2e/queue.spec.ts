import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import pg from 'pg';
import { today } from '../../src/lib/time';
import { check, newPage, openClinic, PASS, signIn, skipPip, test, watch } from './helpers';

/** A session around now, whatever the hour, and a doctor to hold it. */
async function sessionNow(clinic: string): Promise<string> {
  const c = new pg.Client({ connectionString: process.env.TEST_OWNER_DATABASE_URL });
  await c.connect();
  const t = await c.query('SELECT schema_name FROM platform.tenants WHERE clinic_name = $1', [clinic]);
  const schema = t.rows[0].schema_name;
  const d = await c.query(
    `INSERT INTO "${schema}".doctors (id, full_name, display_name, registration_number, created_by) VALUES (gen_random_uuid(), 'Ruwan Silva', 'Dr Ruwan Silva', 'DOC-000001', gen_random_uuid()) RETURNING id`,
  );
  const s = await c.query(
    `INSERT INTO "${schema}".consultation_sessions (id, doctor_id, local_date, start_at, end_at, capacity, expected_duration_minutes, created_by) VALUES (gen_random_uuid(), $1, $2, now() - interval '10 minutes', now() + interval '3 hours', 20, 10, gen_random_uuid()) RETURNING id`,
    [d.rows[0].id, today()],
  );
  await c.end();
  return s.rows[0].id;
}

test('a morning at the clinic: SMS, arriving, the live queue and the patient’s phone', async ({ browser, page }) => {
  test.setTimeout(180_000);
  const id = randomUUID().slice(0, 8);
  const clinic = `Hill View ${id}`;
  const errors: string[] = [];
  watch(page, errors);
  const admin = await openClinic(browser, id);
  watch(admin, errors);
  const session = await sessionNow(clinic);

  // Platform: practice mode, and SMS on for this clinic
  await admin.goto('/admin/sms?show=setup');
  await admin.getByText('Live', { exact: true }).last().click();
  await admin.getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByText('Enter the API key')).toBeVisible();
  await check(admin, 'p5-gateway');
  await admin.getByText('Practice', { exact: true }).last().click();
  await admin.getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByText('Saved.', { exact: true })).toBeVisible();
  await admin.goto('/admin/sms');
  await expect(admin.getByText('The sender is not running')).toHaveCount(0);
  await admin.getByLabel('Find a clinic').fill(id);
  await admin.getByRole('link', { name: new RegExp(id) }).click();
  await admin.getByRole('button', { name: 'Turn on' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(admin.getByText('On', { exact: true })).toBeVisible();
  await check(admin, 'p5-admin-clinic');

  // Manager: choose messages
  await signIn(page, `mgr_${id}@example.com`);
  await page.getByRole('heading', { name: 'Hello, Ishara' }).waitFor();
  await page.goto('/clinic/messages/settings');
  await page.getByLabel('Send SMS to patients').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Send SMS to patients')).toBeChecked();
  await check(page, 'p5-sms-settings');

  // Three patients booked
  const bookings: string[] = [];
  for (const [i, name] of ['Kumari Jayasinghe', 'Mohamed Rizwan', 'Priya Selvarajah'].entries()) {
    await page.goto('/clinic/patients/new?after=book');
    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Phone', { exact: true }).fill(`071 555 02${i}7`);
    await page.getByRole('button', { name: 'Save and book' }).click();
    await page.getByRole('link', { name: /Dr Ruwan Silva/ }).click();
    await page.getByRole('button', { name: 'Review booking' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Book now' }).click();
    await page.getByText('Give the patient this number').waitFor();
    bookings.push(new URL(page.url()).pathname);
  }
  await expect(async () => {
    await page.reload();
    await expect(page.getByText('Practice only')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole('button', { name: 'Create link' }).click();
  const link = new URL(((await page.getByTestId('track-link').textContent()) ?? '').trim()).pathname;
  await check(page, 'p5-booking');
  await page.getByRole('link', { name: /Booking confirmed/ }).click();
  await expect(page.getByText(/Your appointment is confirmed\. Queue Number: 003/)).toBeVisible();
  await check(page, 'p5-message');

  // The third patient’s phone, not signed in
  const phone = await newPage(browser);
  watch(phone, errors);
  const answer = await phone.goto(link);
  expect(answer?.headers()['cache-control']).toContain('no-store');
  expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(phone.getByText('Tell reception when you arrive')).toBeVisible();
  for (const secret of ['Priya', '0715550227', '071 555', 'PAT-']) await expect(phone.locator('body')).not.toContainText(secret);
  expect(await phone.content()).not.toContain('Selvarajah');

  // Start, and everyone arrives; a second desk watches live
  await page.goto('/clinic');
  await page.getByRole('link', { name: /Dr Ruwan Silva/ }).click();
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/queue$/);
  const desk2 = await (await browser.newContext({ ...test.info().project.use, storageState: await page.context().storageState() })).newPage();
  await skipPip(desk2);
  watch(desk2, errors);
  await desk2.goto(`/clinic/sessions/${session}/queue`);
  await expect(desk2.getByText('Not arrived (3)')).toBeVisible();
  for (const name of ['Kumari Jayasinghe', 'Mohamed Rizwan', 'Priya Selvarajah']) await page.getByRole('button', { name: `Arrived ${name}` }).click();
  await expect(page.getByText('Waiting (3)')).toBeVisible();
  await expect(desk2.getByText('Waiting (3)')).toBeVisible();
  await expect(phone.getByText('2 people before you')).toBeVisible();
  await check(page, 'p5-queue-waiting');
  await check(phone, 'p5-track-waiting');

  // First visit; the patient’s phone follows
  await page.getByRole('button', { name: 'Call next' }).click();
  await expect(page.getByRole('button', { name: 'Went in' })).toBeVisible();
  await expect(desk2.getByRole('button', { name: 'Went in' })).toBeVisible();
  await expect(phone.getByText('1 person before you')).toBeVisible();
  const name = await page.getByTestId('now-name').boundingBox();
  for (const b of ['Went in', 'Call again', 'Not here']) {
    const box = await page.getByRole('button', { name: b }).boundingBox();
    const apart = !name || !box || name.x + name.width <= box.x || box.x + box.width <= name.x || name.y + name.height <= box.y || box.y + box.height <= name.y;
    expect(apart, `name overlaps ${b}`).toBe(true);
  }
  await check(page, 'p5-queue-called');
  await page.getByRole('button', { name: 'Call again' }).click();
  await page.getByRole('button', { name: 'Went in' }).click();
  await page.getByRole('button', { name: 'Finished' }).click();

  // Second is not here, so the third is next; then put back
  await page.getByRole('button', { name: 'Call next' }).click();
  await page.getByRole('button', { name: 'Not here' }).click();
  await expect(page.getByText('Set aside (1)')).toBeVisible();
  await expect(phone.getByText('You are next')).toBeVisible();
  await page.getByRole('button', { name: 'Put back Mohamed Rizwan' }).click();
  await expect(page.getByText('Waiting (2)')).toBeVisible();
  await page.getByRole('button', { name: 'More for Mohamed Rizwan' }).click();
  await check(page, 'p5-row-menu');
  await page.getByRole('dialog').getByRole('button', { name: 'Put on hold' }).click();
  await expect(page.getByText('Set aside (1)')).toBeVisible();

  // Doctor is late, then continues
  await page.getByRole('button', { name: 'Doctor is late' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Say why, in a few words')).toBeVisible();
  await page.getByRole('dialog').getByLabel('Why?').fill('Held up at the hospital');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(phone.getByText('The doctor is running late.')).toBeVisible();
  await page.getByRole('button', { name: 'Start now' }).click();
  await page.getByRole('button', { name: 'Call next' }).click();
  await expect(phone.getByText('Please go in now')).toBeVisible();
  await check(phone, 'p5-track-called');
  await page.getByRole('button', { name: 'Went in' }).click();
  await page.getByRole('button', { name: 'Finished' }).click();
  await expect(phone.getByText('Your visit is complete')).toBeVisible();

  // End of session: the one on hold did not come back
  await page.getByRole('button', { name: 'End session' }).click();
  await expect(page.getByRole('dialog').getByText('1 person was not seen')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'End session' }).click();
  await expect(page.getByText('Finished (3)')).toBeVisible();
  await expect(page.getByText('Did not come')).toBeVisible();
  await check(page, 'p5-queue-ended');
  await page.goto('/clinic/messages');
  await expect(page.getByRole('link', { name: /Turn is near/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Doctor is late/ }).first()).toBeVisible();
  await check(page, 'p5-messages');
  await phone.goto(`/track/${'x'.repeat(43)}`);
  await expect(phone.getByText('This link has ended')).toBeVisible();

  // A cashier cannot open the queue or its live feed
  await page.goto('/clinic/staff');
  await page.getByLabel('Their email').fill(`cash_${id}@example.com`);
  await page.getByRole('main').getByText('Cashier', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const invite = new URL(((await page.getByTestId('invite-link').textContent()) ?? '').trim()).pathname;
  const cashier = await newPage(browser);
  await cashier.goto(invite);
  await cashier.getByLabel('Your full name').fill('Cash Person');
  await cashier.getByLabel('Choose a password').fill(PASS);
  await cashier.getByRole('button', { name: 'Create my account' }).click();
  await cashier.getByText('Your account is ready').waitFor();
  await signIn(cashier, `cash_${id}@example.com`);
  await cashier.getByRole('heading', { name: 'Hello, Cash' }).waitFor();
  for (const path of [`/clinic/sessions/${session}/queue`, '/clinic/messages', bookings[0] as string]) {
    await cashier.goto(path);
    await expect(cashier).toHaveURL(/\/clinic$/);
  }
  expect((await cashier.request.get(`/api/live/session/${session}`)).status()).toBe(403);
  expect((await phone.request.get(`/api/live/session/${session}`)).status()).toBe(403);
  expect(errors).toEqual([]);
});
