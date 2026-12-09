import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { today } from '../../src/lib/time';
import { check, newPage, openClinic, PASS, signIn, watch } from './helpers';

test('a clinic takes money: prices, cashier, bills, refunds, reports', async ({ browser, page }) => {
  test.setTimeout(240_000);
  const id = randomUUID().slice(0, 8);
  const errors: string[] = [];
  watch(page, errors);
  await openClinic(browser, id);
  await signIn(page, `mgr_${id}@example.com`);
  await page.getByRole('heading', { name: 'Hello, Ishara' }).waitFor();

  // Clinic details and prices
  await page.goto('/clinic/settings/notice');
  await expect(page.getByText('First add your clinic’s address')).toBeVisible();
  await page.goto('/print/patient-notice');
  await expect(page).toHaveURL(/settings\/notice$/);
  await page.goto('/clinic/settings');
  await page.getByLabel('Address').fill('12 Hill Road\nKandy');
  await page.getByLabel('Phone numbers').fill('081 222 3344');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await check(page, 'p7-settings');
  await page.goto('/clinic/settings/notice');
  await page.getByLabel('Who patients ask').fill('Ishara Perera, manager');
  await page.getByLabel('How long you keep records').fill('10 years after the last visit');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await check(page, 'notice-settings');
  const notice = await page.context().newPage();
  watch(notice, errors);
  await notice.goto('/print/patient-notice');
  await expect(notice.getByText('speak to Ishara Perera, manager')).toBeVisible();
  await expect(notice.getByText('10 years after the last visit')).toBeVisible();
  await expect(notice.getByText('DRAFT')).toBeVisible();
  await check(notice, 'notice');
  expect((await notice.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  if (process.env.SHOTS) await notice.pdf({ path: `${process.env.SHOTS}/${test.info().project.name}-notice.pdf`, preferCSSPageSize: true });
  // Still one page with the longest text a clinic can enter
  const longest = new pg.Client({ connectionString: process.env.TEST_OWNER_DATABASE_URL });
  await longest.connect();
  const where = `"${(await longest.query('SELECT schema_name FROM platform.tenants WHERE clinic_name = $1', [`Hill View ${id}`])).rows[0].schema_name}".billing_settings`;
  const before = (await longest.query(`SELECT display_name, address, contact, privacy_contact, records_kept FROM ${where}`)).rows[0];
  const put = (v: string[]) => longest.query(`UPDATE ${where} SET display_name = $1, address = $2, contact = $3, privacy_contact = $4, records_kept = $5`, v);
  const words = (n: number) => 'Long words '.repeat(40).slice(0, n);
  await put([words(160), words(300), words(160), words(160), words(200)]);
  await notice.reload();
  expect((await notice.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  await put(Object.values(before));
  await longest.end();
  await notice.close();
  await page.goto('/clinic/settings/prices');
  await expect(page.getByText('Doctor’s fee')).toBeVisible();
  await check(page, 'p7-prices');
  await page.getByRole('button', { name: 'Add price' }).click();
  const panel = page.getByRole('dialog', { name: 'Add price' });
  await panel.getByLabel('Name').fill('ECG');
  await panel.getByLabel('Price (Rs)').fill('abc');
  await panel.getByRole('button', { name: 'Add price' }).click();
  await expect(panel.getByText('Enter an amount, such as 1500')).toBeVisible();
  await panel.getByLabel('Price (Rs)').fill('1,250');
  await panel.getByLabel('Kind').selectOption({ label: 'Tests' });
  await check(page, 'p7-price-new');
  await panel.getByRole('button', { name: 'Add price' }).click();
  await expect(page.getByRole('link', { name: /ECG/ })).toContainText('Rs 1,250.00');
  await page.goto('/clinic/settings/bills');
  await check(page, 'p7-bill-settings');
  await page.getByText('This clinic is registered for VAT').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Enter the registration number')).toBeVisible();
  await page.reload();
  await page.getByLabel('Message at the bottom').fill('Thank you. Get well soon.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();

  // Doctor with an SLMC number
  await page.goto('/clinic/doctors/new');
  await page.getByLabel('Full name').fill('Ruwan Silva');
  await page.getByLabel('Name patients see').fill('Dr Ruwan Silva');
  await page.getByLabel('SLMC registration number').fill('45678');
  await page.getByLabel('Specialization').selectOption({ label: 'Cardiology' });
  await page.getByLabel('Qualification').selectOption({ label: 'MBBS' });
  await page.getByLabel('Mobile number').fill('0771234567');
  await page.getByRole('button', { name: 'Add doctor' }).click();
  await expect(page.getByText('45678', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mark as checked' }).click();
  await expect(page.getByRole('dialog').getByText('Their SLMC number is 45678.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, checked' }).click();
  await page.getByText('Papers checked', { exact: true }).waitFor();

  // Two patients the doctor has seen, one with a signed prescription
  const c = new pg.Client({ connectionString: process.env.TEST_OWNER_DATABASE_URL });
  await c.connect();
  const s = `"${(await c.query('SELECT schema_name FROM platform.tenants WHERE clinic_name = $1', [`Hill View ${id}`])).rows[0].schema_name}"`;
  const session = (
    await c.query(
      `INSERT INTO ${s}.consultation_sessions (id, doctor_id, local_date, start_at, end_at, capacity, expected_duration_minutes, created_by, status) SELECT gen_random_uuid(), id, $1, now() - interval '10 minutes', now() + interval '3 hours', 20, 10, id, 'SCHEDULED' FROM ${s}.doctors RETURNING id`,
      [today()],
    )
  ).rows[0].id;
  for (const [i, name] of ['Kumari Jayasinghe', 'Mohamed Rizwan'].entries()) {
    await page.goto('/clinic/patients/new?after=book');
    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Phone', { exact: true }).fill(`071 555 04${i}7`);
    await page.getByRole('button', { name: 'Save and book' }).click();
    await page.getByRole('link', { name: /Dr Ruwan Silva/ }).click();
    await page.getByRole('button', { name: 'Review booking' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Book now' }).click();
    await page.getByText('Give the patient this number').waitFor();
  }
  await c.query(
    `UPDATE ${s}.queue_entries SET state = 'COMPLETED', checked_in_at = now() - interval '30 minutes', service_started_at = now() - interval '12 minutes', finished_at = now() WHERE session_id = $1`,
    [session],
  );
  const a = (
    await c.query(
      `SELECT a.id, a.patient_id, x.doctor_id FROM ${s}.appointments a JOIN ${s}.consultation_sessions x ON x.id = a.session_id ORDER BY a.queue_number`,
    )
  ).rows[0];
  const e = (
    await c.query(
      `INSERT INTO ${s}.clinical_encounters (id, appointment_id, patient_id, doctor_id, session_id, chief_complaint, created_by) VALUES (gen_random_uuid(), $1, $2, $3, $4, 'Private chest pain', $3) RETURNING id`,
      [a.id, a.patient_id, a.doctor_id, session],
    )
  ).rows[0].id;
  const rx = (
    await c.query(
      `INSERT INTO ${s}.prescriptions (id, encounter_id, patient_id, doctor_id, created_by) VALUES (gen_random_uuid(), $1, $2, $3, $3) RETURNING id`,
      [e, a.patient_id, a.doctor_id],
    )
  ).rows[0].id;
  await c.query(
    `INSERT INTO ${s}.prescription_items (id, prescription_id, sort_order, medicine_name, dose, frequency, duration, quantity) VALUES (gen_random_uuid(), $1, 1, 'Sample medicine A', '1 tablet', 'Twice a day', '5 days', '10')`,
    [rx],
  );
  await c.query(`UPDATE ${s}.prescriptions SET status = 'SIGNED', signed_at = now(), signed_by = created_by WHERE id = $1`, [rx]);

  // Cashier joins
  const join = async (job: string, email: string, name: string) => {
    await page.goto('/clinic/staff');
    await page.getByLabel('Their email').fill(email);
    await page.getByRole('main').getByText(job, { exact: true }).first().click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    const link = new URL(((await page.getByTestId('invite-link').textContent()) ?? '').trim()).pathname;
    const p = await newPage(browser);
    watch(p, errors);
    await p.goto(link);
    await p.getByLabel('Your full name').fill(name);
    await p.getByLabel('Choose a password').fill(PASS);
    await p.getByRole('button', { name: 'Create my account' }).click();
    await p.getByText('Your account is ready').waitFor();
    await signIn(p, email);
    await p.getByRole('heading', { name: 'Hello' }).waitFor();
    return p;
  };
  const till = await join('Cashier', `till_${id}@example.com`, 'Nadeeka Silva');
  await expect(till.getByRole('link', { name: /Kumari/ })).toBeVisible();
  await check(till, 'p7-cashier-home');
  await till.getByRole('link', { name: 'Cashier', exact: true }).filter({ visible: true }).click();
  await till.getByRole('heading', { name: 'Cashier' }).waitFor();
  await check(till, 'p7-cashier');

  // Standard fees, medicine price asked, no discounts, no notes
  await till.getByRole('link', { name: /Kumari/ }).click();
  await expect(till.getByText('Sample medicine A')).toBeVisible();
  expect(await till.content()).not.toContain('Private chest pain');
  await expect(till.getByTestId('total')).toHaveText('Rs 2,000.00');
  await expect(till.getByRole('button', { name: /Discount/ })).toHaveCount(0);
  await till.getByRole('button', { name: /^Medicines/ }).click();
  await till.getByRole('button', { name: /^Take/ }).click();
  await expect(till.getByText('Check the price of Medicines.')).toBeVisible();
  await till.getByLabel('Price of Medicines').fill('45.50');
  for (let i = 0; i < 9; i++) await till.getByRole('button', { name: 'More Medicines' }).click();
  await expect(till.getByTestId('total')).toHaveText('Rs 2,455.00');
  await till.getByLabel('Price of Doctor’s fee').fill('1000');
  await till.getByRole('button', { name: /^Take/ }).click();
  await expect(till.getByText('Only a manager can charge less')).toBeVisible();
  await till.getByLabel('Price of Doctor’s fee').fill('1500');
  await till.getByLabel('Cash they gave').fill('2000');
  await expect(till.getByText('This is less than the total.')).toBeVisible();
  await till.getByRole('button', { name: 'Rs 5,000' }).click();
  await expect(till.getByText('Give back Rs 2,545.00')).toBeVisible();
  await check(till, 'p7-till');

  // A lost connection, then the same button: charged once
  await till.context().setOffline(true);
  await till.getByRole('button', { name: /^Take/ }).click();
  await expect(till.getByText('you will not be charged twice')).toBeVisible();
  await till.context().setOffline(false);
  await till.getByRole('button', { name: 'Take Rs 2,455.00' }).click();
  await expect(till.getByRole('heading', { name: 'Rs 2,455.00 paid' })).toBeVisible();
  await expect(till.getByText('Give back Rs 2,545.00')).toBeVisible();
  await check(till, 'p7-paid');
  const receiptHref = (await till.getByRole('link', { name: 'Print receipt' }).getAttribute('href')) ?? '';
  const receipt = await till.context().newPage();
  watch(receipt, errors);
  expect((await receipt.goto(receiptHref))?.headers()['cache-control']).toContain('no-store');
  await expect(receipt.getByText('RCT-000001')).toBeVisible();
  await expect(receipt.getByText('Thank you. Get well soon.')).toBeVisible();
  await expect(receipt.getByText('Nadeeka Silva')).toBeVisible();
  await check(receipt, 'p7-receipt');
  // On paper: one page, and no button
  const paper = (await receipt.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(paper.match(/\/Type \/Page\b/g)).toHaveLength(1);
  if (process.env.SHOTS) await receipt.pdf({ path: `${process.env.SHOTS}/${test.info().project.name}-receipt.pdf`, width: '80mm', height: '200mm' });
  await receipt.goto(`/print/prescription/${rx}`);
  await expect(receipt.getByText('SLMC Reg. No. 45678')).toBeVisible();
  await receipt.close();
  expect((await c.query(`SELECT count(*)::int AS n FROM ${s}.invoices`)).rows[0].n).toBe(1);

  // Saved for later, opened again, charged by card
  await till.getByRole('link', { name: 'Next patient' }).click();
  await expect(till.getByRole('link', { name: /Kumari/ })).toHaveCount(0);
  await till.getByRole('link', { name: /Rizwan/ }).click();
  await till.getByRole('button', { name: 'Remove Clinic fee' }).click();
  await till.getByRole('button', { name: 'Save for later' }).click();
  await expect(till.getByRole('heading', { name: 'Draft bill' })).toBeVisible();
  await check(till, 'p7-draft');
  await till.getByRole('link', { name: 'Open at cashier' }).click();
  await till.getByRole('button', { name: /^ECG/ }).click();
  await till.getByText('Card', { exact: true }).click();
  await till.getByLabel('Slip or reference').fill('SLIP 88');
  await till.getByRole('button', { name: 'Take Rs 2,750.00' }).click();
  await expect(till.getByRole('heading', { name: 'Rs 2,750.00 paid' })).toBeVisible();

  // Someone without a visit; the bill is issued unpaid, then part paid
  await till.getByRole('link', { name: 'Next patient' }).click();
  await expect(till.getByText('Nobody is waiting to pay.')).toBeVisible();
  await till.getByRole('link', { name: 'Another patient' }).click();
  await till.getByLabel('Name, phone or patient number').fill('Kumari');
  await till.getByRole('link', { name: /Kumari/ }).click();
  await till.getByRole('button', { name: /^Lab test/ }).click();
  await till.getByRole('button', { name: 'Save for later' }).click();
  await till.getByRole('button', { name: 'Issue without payment' }).click();
  await till.getByRole('dialog').getByRole('button', { name: 'Issue' }).click();
  await expect(till.getByText('Not paid', { exact: true })).toBeVisible();
  await till.getByRole('button', { name: 'Take payment' }).click();
  const dialog = till.getByRole('dialog');
  await dialog.getByLabel('Amount').fill('5000');
  await dialog.getByRole('button', { name: 'Save payment' }).click();
  await expect(dialog.getByText('Only Rs 1,200.00 is left')).toBeVisible();
  await dialog.getByLabel('Amount').fill('200');
  await check(till, 'p7-pay-dialog');
  await dialog.getByRole('button', { name: 'Save payment' }).click();
  await expect(till.getByText('Part paid', { exact: true })).toBeVisible();
  await expect(till.getByRole('button', { name: 'Give back' })).toHaveCount(0);
  await expect(till.getByRole('button', { name: 'Cancel bill' })).toHaveCount(0);
  const billUrl = till.url();

  // Manager: credit, give back, print
  await page.goto(billUrl);
  await page.getByRole('button', { name: 'Reduce the bill' }).click();
  const box = page.getByRole('dialog');
  await box.getByLabel('Reduce by').fill('1200');
  await box.getByRole('button', { name: 'Reduce', exact: true }).click();
  await expect(box.getByText('Give a short reason')).toBeVisible();
  await box.getByLabel('Reduce by').fill('1200');
  await box.getByLabel('Why?').fill('Test not done');
  await box.getByRole('button', { name: 'Reduce', exact: true }).click();
  await expect(page.getByText('Give money back', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Give back' }).click();
  await expect(page.getByRole('dialog').getByLabel('Amount')).toHaveValue('200.00');
  await page.getByRole('dialog').getByLabel('Why?').fill('Test not done');
  await page.getByRole('dialog').getByRole('button', { name: 'Give back' }).click();
  await expect(page.getByText('Credited', { exact: true })).toBeVisible();
  await check(page, 'p7-bill');
  await page.goto(`/print/bill/${billUrl.split('/').at(-1)}`);
  await expect(page.getByText('CN-000001')).toBeVisible();
  await check(page, 'p7-print-bill');
  if (process.env.SHOTS) await page.pdf({ path: `${process.env.SHOTS}/${test.info().project.name}-bill.pdf`, preferCSSPageSize: true });
  await page.goto('/clinic/bills');
  await expect(page.getByText('INV-000003')).toBeVisible();
  await check(page, 'p7-bills');
  await page.goto('/clinic/bills/payments');
  await check(page, 'p7-payments');
  await page.goto('/clinic/patients?q=Kumari');
  await page.getByRole('link', { name: /Kumari/ }).click();
  await expect(page.getByText('INV-000001')).toBeVisible();

  // Reports
  // Older payments for the charts. Only the owner can step around the rule, and only by switching it off.
  await c.query(`ALTER TABLE ${s}.payments DISABLE TRIGGER payment_fits`);
  for (let d = 1; d < 7; d++)
    await c.query(
      `INSERT INTO ${s}.payments (id, payment_reference, receipt_number, invoice_id, amount, method, idempotency_key, recorded_by, recorded_at) SELECT gen_random_uuid(), 'T' || $1, 'T' || $1, id, 400 + 300 * ($1::int % 4), 'CASH', 'test-' || $1, created_by, now() - $1::int * interval '1 day' FROM ${s}.invoices WHERE invoice_number = 'INV-000001'`,
      [d],
    );
  await page.goto('/clinic/reports');
  await expect(page.getByText('Rs 5,405.00').first()).toBeVisible();
  await check(page, 'p7-overview');
  await page.getByLabel('When').selectOption({ label: 'Last 7 days' });
  await expect(page.getByRole('heading', { name: 'Money taken' })).toBeVisible();
  await check(page, 'p7-overview-week');
  for (const [name, has] of [
    ['money', 'Cash, after cash given back'],
    ['bills', 'INV-000003'],
    ['bookings', 'Mohamed Rizwan'],
    ['patients', 'Kumari Jayasinghe'],
    ['doctors', '45678'],
    ['income', 'No booking'],
    ['sessions', 'No booking'],
  ] as const) {
    await page.goto(`/clinic/reports/${name}`);
    await expect(page.getByText(has).first()).toBeVisible();
    await check(page, `p7-report-${name}`);
  }
  await page.goto('/clinic/reports/bills');
  for (const [label, ext] of [
    ['CSV', 'csv'],
    ['Excel', 'xlsx'],
  ] as const) {
    const wait = page.waitForEvent('download');
    await page.getByRole('link', { name: label }).click();
    const file = await wait;
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`));
    const body = readFileSync(await file.path());
    if (ext === 'csv') expect(body.toString()).toContain('INV-000003');
    else expect(body.subarray(0, 2).toString()).toBe('PK');
  }
  await page.goto('/print/report/income');
  await expect(page.getByText('Printed')).toBeVisible();
  await check(page, 'p7-print-report');
  if (process.env.SHOTS) await page.pdf({ path: `${process.env.SHOTS}/${test.info().project.name}-report.pdf`, preferCSSPageSize: true });

  // Who may not see money
  for (const path of [
    '/clinic/reports/income',
    '/clinic/settings',
    '/clinic/settings/prices',
    '/clinic/settings/notice',
    '/print/patient-notice',
    '/print/report/doctors',
  ]) {
    await till.goto(path);
    await expect(till, path).toHaveURL(/\/clinic$/);
  }
  expect((await till.request.get('/clinic/reports/income/file?as=csv')).status()).toBe(404);
  await till.goto('/clinic/reports');
  await expect(till).toHaveURL(/reports\/money$/);
  await expect(till.getByRole('link', { name: 'Income by doctor' })).toHaveCount(0);
  const desk = await join('Receptionist', `desk_${id}@example.com`, 'Front Desk');
  for (const path of ['/clinic/cashier', '/clinic/bills', billUrl, '/clinic/reports', '/clinic/reports/money', receiptHref, '/print/report/money']) {
    await desk.goto(path);
    await expect(desk, path).toHaveURL(/\/clinic$/);
  }
  expect((await desk.request.get('/clinic/reports/money/file?as=csv', { maxRedirects: 0 })).status()).not.toBe(200);
  expect(await desk.content()).not.toContain('Rs ');
  await c.end();
  expect(errors.filter((x) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|404/.test(x))).toEqual([]);
});
