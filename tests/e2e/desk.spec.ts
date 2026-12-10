import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { addDays, showDay, today } from '../../src/lib/time';
import { check, newPage, openClinic, PASS, signIn, test, watch } from './helpers';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (iso: string) => DAY_NAMES[new Date(`${iso}T00:00:00Z`).getUTCDay()] as string;

async function join(page: Page, link: string, name: string, email: string) {
  await page.goto(new URL(link).pathname);
  await page.getByLabel('Your full name').fill(name);
  await page.getByLabel('Choose a password').fill(PASS);
  await page.getByRole('button', { name: 'Create my account' }).click();
  await page.getByText('Your account is ready').waitFor();
  await signIn(page, email);
}

test('the desk runs from adding a doctor to moving a booking', async ({ browser, page }) => {
  test.setTimeout(180_000);
  const id = randomUUID().slice(0, 8);
  const errors: string[] = [];
  watch(page, errors);
  await openClinic(browser, id);
  await signIn(page, `mgr_${id}@example.com`);
  await page.getByRole('heading', { name: 'Hello, Ishara' }).waitFor();
  await check(page, 'p4-home-empty');

  // Doctor and weekly hours
  await page.getByRole('link', { name: 'Add a doctor' }).click();
  await page.getByLabel('Full name').fill('Nimali Perera');
  await page.getByLabel('Name patients see').fill('Dr Nimali Perera');
  await page.getByLabel('Specialization').selectOption({ label: 'Family Medicine' });
  await page.getByRole('button', { name: 'Add doctor' }).click();
  await expect(page.getByText('Choose one')).toBeVisible();
  await expect(page.getByLabel('Specialization')).toHaveValue(/.+/);
  await page.getByLabel('Qualification').selectOption({ label: 'MBBS' });
  await page.getByLabel('Mobile number').fill('0771234567');
  await check(page, 'p4-doctor-form');
  await page.getByRole('button', { name: 'Add doctor' }).click();
  await expect(page.getByRole('heading', { name: 'Dr Nimali Perera' })).toBeVisible();
  await page.getByRole('link', { name: 'Add', exact: true }).click();
  await page.getByText(weekday(addDays(today(), 1)), { exact: true }).click();
  await page.getByText(weekday(addDays(today(), 3)), { exact: true }).click();
  await page.getByLabel('Most patients').fill('99');
  await page.getByRole('button', { name: 'Save schedule' }).click();
  await expect(page.getByText('Use 24 or fewer')).toBeVisible();
  await check(page, 'p4-schedule-error');
  await page.getByLabel('Most patients').fill('20');
  await page.getByRole('button', { name: 'Save schedule' }).click();
  await expect(page.getByText(/Saved\. \d+ sessions added/)).toBeVisible();
  await page.getByRole('link', { name: 'Done' }).click();
  await page.getByText('Change', { exact: true }).first().click();
  await page.getByLabel('Most patients').first().fill('12');
  await page.getByRole('button', { name: 'Change all upcoming' }).first().click();
  await expect(page.getByText(/upcoming sessions changed/)).toBeVisible();
  await expect(page.getByLabel('Most patients').first()).toHaveValue('12');
  await check(page, 'p4-doctor');
  await page.getByRole('button', { name: 'Mark as checked' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, checked' }).click();
  await expect(page.getByText('Papers checked', { exact: true })).toBeVisible();
  await page.getByLabel('Their email').fill(`doc_${id}@example.com`);
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const doctorLink = ((await page.getByTestId('invite-link').textContent()) ?? '').trim();

  // Receptionist joins
  await page.goto('/clinic/staff');
  await page.getByLabel('Their email').fill(`desk_${id}@example.com`);
  await page.getByText('Receptionist', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const deskLink = ((await page.getByTestId('invite-link').textContent()) ?? '').trim();
  const desk = await newPage(browser);
  watch(desk, errors);
  await join(desk, deskLink, 'Kamal Silva', `desk_${id}@example.com`);
  await desk.getByRole('heading', { name: 'Hello, Kamal' }).waitFor();
  await desk.goto('/clinic/doctors');
  await expect(desk).toHaveURL(/\/clinic$/);

  // Book a new patient
  await desk.getByRole('link', { name: 'New booking' }).click();
  await desk.getByLabel('Name, phone or patient number').fill('Kumari');
  await expect(desk.getByText('Nobody matches that.')).toBeVisible();
  await desk.getByRole('button', { name: 'New patient' }).click();
  const panel = desk.getByRole('dialog', { name: 'New patient' });
  await expect(panel.getByLabel('Full name')).toHaveValue('Kumari');
  await panel.getByLabel('Full name').fill('Kumari Jayasinghe');
  await panel.getByRole('button', { name: 'Save and book' }).click();
  await expect(panel.getByText('Enter a phone number')).toBeVisible();
  await expect(panel.getByLabel('Phone', { exact: true })).toBeFocused();
  await panel.getByLabel('Phone', { exact: true }).fill('71 555 0101');
  await panel.getByLabel('Or age, if not known').fill('54');
  await panel.getByText('Female', { exact: true }).click();
  await check(desk, 'p4-patient-form');
  await panel.getByRole('button', { name: 'Save and book' }).click();
  await expect(desk.getByText('Kumari Jayasinghe')).toBeVisible();
  await expect(desk.getByText('Choose a time above.')).toBeVisible();
  await check(desk, 'p4-when');
  await desk
    .getByRole('link', { name: /Dr Nimali Perera/ })
    .first()
    .click();
  await check(desk, 'p4-confirm');
  await desk.getByText('Walked in', { exact: true }).click();
  await desk.getByRole('button', { name: 'Review booking' }).click();
  await expect(desk.getByRole('dialog').getByText('Walked in. They are marked as arrived.')).toBeVisible();
  await desk.getByRole('dialog').getByRole('button', { name: 'Book now' }).click();
  await expect(desk.getByText('Give the patient this number')).toBeVisible();
  await expect(desk.getByText('Queue number 001')).toBeVisible();
  await check(desk, 'p4-booked');

  // Family on the same phone
  await desk.goto('/clinic/patients/new');
  await desk.getByLabel('Full name').fill('Amal Jayasinghe');
  await desk.getByLabel('Phone', { exact: true }).fill('+94 71 555 0101');
  await desk.getByRole('button', { name: 'Save patient' }).click();
  await expect(desk.getByText('This phone belongs to another patient')).toBeVisible();
  await check(desk, 'p4-duplicate');
  await desk.getByRole('button', { name: 'No, this is a different person' }).click();
  await expect(desk.getByRole('heading', { name: 'Amal Jayasinghe' })).toBeVisible();
  await expect(desk.getByRole('heading', { name: 'Same phone' })).toBeVisible();
  await desk.goto('/clinic/patients?q=0715550101');
  await expect(desk.getByText('Kumari Jayasinghe')).toBeVisible();
  await check(desk, 'p4-patients');
  await desk.getByRole('link', { name: /Kumari/ }).click();
  await check(desk, 'p4-patient');

  // Move, then cancel
  await desk.getByRole('link', { name: /001/ }).click();
  await desk.getByRole('link', { name: 'Move', exact: true }).click();
  await desk
    .getByRole('link', { name: /Dr Nimali Perera/ })
    .first()
    .click();
  await desk.getByLabel('Why?').fill('Patient asked');
  await desk.getByRole('button', { name: 'Move booking' }).click();
  await expect(desk.getByText('Reason for move')).toBeVisible();
  await desk.getByRole('link', { name: 'Earlier booking' }).click();
  await expect(desk.getByText('This was moved.')).toBeVisible();
  await desk.getByRole('link', { name: 'See the new booking' }).click();
  await desk.goto(`/clinic/bookings?d=${addDays(today(), 3)}`);
  await expect(desk.getByText('Kumari Jayasinghe')).toBeVisible();
  await check(desk, 'p4-bookings');

  // Doctor sees their own calendar and patient only
  const doctor = await newPage(browser);
  watch(doctor, errors);
  await join(doctor, doctorLink, 'Nimali Perera', `doc_${id}@example.com`);
  await doctor.getByRole('heading', { name: 'Hello, Nimali' }).waitFor();
  await doctor.goto(`/clinic/calendar?d=${addDays(today(), 3)}`);
  await expect(doctor.getByText('1 of').first()).toBeVisible();
  await check(doctor, 'p4-calendar');
  await doctor.goto('/clinic/bookings');
  await expect(doctor).toHaveURL(/\/clinic$/);

  // Manager: sessions, month, single session, cancel with the booking in it
  await page.goto(`/clinic/sessions?d=${addDays(today(), 3)}`);
  await check(page, 'p4-sessions');
  await page.goto('/clinic/sessions?view=month');
  await check(page, 'p4-month');
  await page.goto(`/clinic/sessions/new?date=${addDays(today(), 3)}`);
  await page.getByLabel('Start').fill('10:00');
  await page.getByLabel('End').fill('11:00');
  await page.getByLabel('Most patients').fill('6');
  await page.getByRole('button', { name: 'Add session' }).click();
  await expect(page.getByText('already has a session at that time')).toBeVisible();
  await page.getByLabel('Start').fill('15:00');
  await page.getByLabel('End').fill('16:00');
  await page.getByRole('button', { name: 'Add session' }).click();
  await expect(page.getByText('Nobody is booked yet.')).toBeVisible();
  await page.goto(`/clinic/sessions?d=${addDays(today(), 3)}`);
  await page
    .getByRole('link', { name: /9:00 am/ })
    .filter({ hasText: '1 of' })
    .click();
  await check(page, 'p4-session');
  await page.getByRole('button', { name: 'Cancel session' }).click();
  await expect(page.getByRole('dialog').getByText('1 booking will be cancelled too')).toBeVisible();
  await page.getByRole('dialog').getByLabel('Why?').fill('Doctor is away');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel session' }).click();
  await expect(page.getByText('Cancelled because')).toBeVisible();
  await desk.goto(`/clinic/bookings?d=${addDays(today(), 3)}&status=CANCELLED`);
  await expect(desk.getByText('Kumari Jayasinghe')).toBeVisible();
  await expect(desk.getByText(showDay(addDays(today(), 3))).first()).toBeVisible();
  expect(errors).toEqual([]);
});
