import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import pg from 'pg';
import { today } from '../../src/lib/time';
import { check, newPage, openClinic, PASS, signIn, test, watch } from './helpers';

test('a doctor sees a patient: queue, notes, allergies, prescription, print', async ({ browser, page }) => {
  test.setTimeout(180_000);
  const id = randomUUID().slice(0, 8);
  const errors: string[] = [];
  watch(page, errors);
  await openClinic(browser, id);
  await signIn(page, `mgr_${id}@example.com`);
  await page.getByRole('heading', { name: 'Hello, Ishara' }).waitFor();

  // Doctor, invited and joined, papers not checked yet
  await page.goto('/clinic/doctors/new');
  await page.getByLabel('Full name').fill('Ruwan Silva');
  await page.getByLabel('Name patients see').fill('Dr Ruwan Silva');
  await page.getByLabel('Specialization').selectOption({ label: 'Cardiology' });
  await page.getByLabel('Qualification').selectOption({ label: 'MBBS' });
  await page.getByLabel('Mobile number').fill('0771234567');
  await page.getByRole('button', { name: 'Add doctor' }).click();
  await page.getByLabel('Their email').fill(`doc_${id}@example.com`);
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const invite = new URL(((await page.getByTestId('invite-link').textContent()) ?? '').trim()).pathname;
  const doctorPage = page.url();
  const doc = await newPage(browser);
  watch(doc, errors);
  await doc.goto(invite);
  await doc.getByLabel('Your full name').fill('Ruwan Silva');
  await doc.getByLabel('Choose a password').fill(PASS);
  await doc.getByRole('button', { name: 'Create my account' }).click();
  await doc.getByText('Your account is ready').waitFor();
  await signIn(doc, `doc_${id}@example.com`);
  await doc.getByRole('heading', { name: 'Hello, Ruwan' }).waitFor();

  // Today's session and two patients
  const c = new pg.Client({ connectionString: process.env.TEST_OWNER_DATABASE_URL });
  await c.connect();
  const schema = (await c.query('SELECT schema_name FROM platform.tenants WHERE clinic_name = $1', [`Hill View ${id}`])).rows[0].schema_name;
  const session = (
    await c.query(
      `INSERT INTO "${schema}".consultation_sessions (id, doctor_id, local_date, start_at, end_at, capacity, expected_duration_minutes, created_by) SELECT gen_random_uuid(), id, $1, now() - interval '10 minutes', now() + interval '3 hours', 20, 10, id FROM "${schema}".doctors RETURNING id`,
      [today()],
    )
  ).rows[0].id;
  await c.end();
  for (const [i, name] of ['Kumari Jayasinghe', 'Mohamed Rizwan'].entries()) {
    await page.goto('/clinic/patients/new?after=book');
    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Phone', { exact: true }).fill(`071 555 03${i}7`);
    await page.getByRole('button', { name: 'Save and book' }).click();
    await page.getByRole('link', { name: /Dr Ruwan Silva/ }).click();
    await page.getByRole('button', { name: 'Review booking' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Book now' }).click();
    await page.getByText('Give the patient this number').waitFor();
  }

  // The doctor runs the queue alone
  await doc.goto('/clinic');
  await doc.getByRole('link', { name: /of 20 booked/ }).click();
  await doc.getByRole('button', { name: 'Start now' }).click();
  await doc.getByRole('button', { name: 'Arrived Kumari Jayasinghe' }).click();
  await expect(doc.getByText('Waiting (1)')).toBeVisible();
  await doc.getByRole('button', { name: 'Call next' }).click();
  await expect(doc.getByRole('button', { name: 'See patient' })).toBeVisible();
  await check(doc, 'p6-queue');
  await doc.getByRole('button', { name: 'See patient' }).click();
  await expect(doc.getByRole('heading', { name: 'Kumari Jayasinghe' })).toBeVisible();

  // Allergies come first
  await expect(doc.getByText('Allergies not asked yet')).toBeVisible();
  await doc.getByRole('button', { name: 'None', exact: true }).click();
  await expect(doc.getByText('No known allergies')).toBeVisible();
  await doc.getByRole('button', { name: 'Add allergy' }).click();
  await doc.getByLabel('Allergic to').fill('Penicillin');
  await doc.getByLabel('What happens?').fill('Rash');
  await doc.getByLabel('How bad?').selectOption({ label: 'Severe' });
  await doc.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(doc.getByText('Rash, severe')).toBeVisible();

  // Readings
  await doc.locator('summary', { hasText: 'Readings' }).click();
  await doc.getByLabel('Pressure, high').fill('148');
  await doc.getByRole('button', { name: 'Save readings' }).click();
  await expect(doc.getByText('Enter both numbers')).toBeVisible();
  await doc.getByLabel('Pressure, high').fill('148');
  await doc.getByLabel('Pressure, low').fill('92');
  await doc.getByRole('button', { name: 'Save readings' }).click();
  await expect(doc.locator('summary', { hasText: '148/92 mmHg' })).toBeVisible();

  // Notes save while typing, and survive a lost connection and a reload
  await doc.getByLabel('What is wrong?').fill('Chest tightness');
  await expect(doc.getByText('Saved', { exact: true })).toBeVisible();
  await doc.context().setOffline(true);
  await doc.getByLabel('What you think it is').fill('Angina, to be checked');
  await expect(doc.getByText('No connection. Trying again.')).toBeVisible();
  await doc.context().setOffline(false);
  await expect(doc.getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 });
  await doc.getByRole('button', { name: 'Add medicine' }).click();
  await doc.getByLabel('Medicine 1', { exact: true }).fill('Sample medicine A');
  await doc.getByLabel('Dose').fill('1 tablet');
  await expect(doc.getByText('Not saved yet')).toBeVisible();
  await expect(doc.getByText('Saved', { exact: true })).toBeVisible();
  await doc.reload();
  await expect(doc.getByLabel('What you think it is')).toHaveValue('Angina, to be checked');
  await expect(doc.getByLabel('Medicine 1', { exact: true })).toHaveValue('Sample medicine A');
  await check(doc, 'p6-notes');

  // Another tab cannot overwrite newer notes
  const tab = await doc.context().newPage();
  await tab.goto(doc.url());
  await doc.getByLabel('Plan').fill('ECG today');
  await expect(doc.getByText('Saved', { exact: true })).toBeVisible();
  await doc.waitForTimeout(1800);
  await tab.getByLabel('Plan').fill('Old tab');
  await expect(tab.getByText('changed somewhere else')).toBeVisible();
  await tab.close({ runBeforeUnload: false });

  // Signing: papers first, then a complete prescription. The doctor is told before they try.
  await expect(doc.getByText('has not checked your papers yet')).toBeVisible();
  const sign = async () => {
    await doc.getByRole('button', { name: 'Sign and finish' }).click();
    await doc.getByRole('dialog').getByRole('button', { name: 'Sign', exact: true }).click();
  };
  await sign();
  await expect(doc.getByText('Your manager must check your papers')).toBeVisible();
  await page.goto(doctorPage);
  await page.getByRole('button', { name: 'Mark as checked' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, checked' }).click();
  await page.getByText('Papers checked', { exact: true }).waitFor();
  await sign();
  await expect(doc.getByText('needs how often')).toBeVisible();
  await doc.getByLabel('How often').fill('Twice a day');
  await doc.getByLabel('For how long').fill('5 days');
  await sign();
  await expect(doc.getByText('Signed. You can call the next patient.')).toBeVisible();
  await expect(doc.getByLabel('What is wrong?')).toHaveCount(0);
  await check(doc, 'p6-signed');

  // Print
  const href = (await doc.getByRole('link', { name: 'Print' }).first().getAttribute('href')) ?? '';
  const paper = await doc.context().newPage();
  watch(paper, errors);
  const answer = await paper.goto(href);
  expect(answer?.headers()['cache-control']).toContain('no-store');
  await expect(paper.getByText('Sample medicine A')).toBeVisible();
  await expect(paper.getByText('DRAFT')).toHaveCount(0);
  await check(paper, 'p6-print');
  await paper.emulateMedia({ media: 'print' });
  await expect(paper.getByRole('button', { name: 'Print or save as PDF' })).toBeHidden();
  await paper.close();

  // Later note, then replace and cancel the prescription
  await doc.getByText('Add a later note').click();
  await doc.getByLabel('Note', { exact: true }).fill('ECG normal');
  await doc.getByLabel('Why now?').fill('Result arrived');
  await doc.getByRole('button', { name: 'Add note' }).click();
  await expect(doc.getByText('Result arrived')).toBeVisible();
  await doc.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(doc.getByText('The earlier one stays valid')).toBeVisible();
  await doc.getByLabel('Dose').fill('2 tablets');
  await doc.getByRole('button', { name: 'Sign prescription' }).click();
  await expect(doc.getByText('Earlier prescriptions (1)')).toBeVisible();
  await expect(doc.getByText(/2 tablets/)).toBeVisible();
  const newHref = (await doc.getByRole('link', { name: 'Print' }).first().getAttribute('href')) ?? '';
  expect(newHref).not.toBe(href);

  // Back to the queue: finished by signing
  await doc.getByRole('link', { name: 'Back to queue' }).click();
  await expect(doc.getByText('1 of 2 seen')).toBeVisible();

  // Manager sees the record; reception sees allergies and dates; cashier sees neither
  await page.goto('/clinic/patients?q=Kumari');
  await page.getByRole('link', { name: /Kumari/ }).click();
  await expect(page.getByText('Angina, to be checked').first()).toBeVisible();
  await check(page, 'p6-patient-manager');
  const patient = page.url();
  for (const [job, email] of [
    ['Receptionist', `desk_${id}@example.com`],
    ['Cashier', `cash_${id}@example.com`],
  ] as const) {
    await page.goto('/clinic/staff');
    await page.getByLabel('Their email').fill(email);
    await page.getByRole('main').getByText(job, { exact: true }).first().click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    const link = new URL(((await page.getByTestId('invite-link').textContent()) ?? '').trim()).pathname;
    const p = await newPage(browser);
    await p.goto(link);
    await p.getByLabel('Your full name').fill(`${job} Person`);
    await p.getByLabel('Choose a password').fill(PASS);
    await p.getByRole('button', { name: 'Create my account' }).click();
    await p.getByText('Your account is ready').waitFor();
    await signIn(p, email);
    await p.getByRole('heading', { name: 'Hello' }).waitFor();
    await p.goto(patient);
    await expect(p.getByRole('heading', { name: 'Kumari Jayasinghe' })).toBeVisible();
    expect(await p.content()).not.toContain('Angina');
    expect(await p.content()).not.toContain('Sample medicine');
    await expect(p.getByText('Penicillin')).toHaveCount(job === 'Receptionist' ? 1 : 0);
    await expect(p.getByRole('heading', { name: 'Past visits' })).toHaveCount(job === 'Receptionist' ? 1 : 0);
    if (job === 'Receptionist') await check(p, 'p6-patient-desk');
    const printed = await p.goto(newHref);
    if (job === 'Receptionist') await expect(p).toHaveURL(/\/clinic$/);
    else expect(printed?.status()).toBe(200);
    expect((await p.goto(href))?.status() === 200 && !p.url().endsWith('/clinic')).toBe(false);
    await p.goto(doc.url());
    // Let any redirect home finish before the next address, or the two navigations collide.
    await p.waitForLoadState('networkidle');
    await p.goto(`/clinic/visits/${randomUUID()}`);
    await expect(p).toHaveURL(/\/clinic$/);
  }
  expect((await (await newPage(browser)).goto(newHref))?.url()).toContain('/sign-in');
  // Losing the connection on purpose leaves network errors in the console; nothing else may.
  expect(errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|404/.test(e))).toEqual([]);
  void session;
});
