import type { GuideScope, Section } from './types';

/*
 * Pip's tour, by job. Each section is short and stands alone, so people can take only the part they need.
 * Targets are data-tour marks on the real screens; a test checks that every one still exists.
 * Plain words, one idea per step, and nothing a step says may need a button pressed.
 */

const around = (portal: 'clinic' | 'admin'): Section => ({
  id: 'around',
  title: 'Getting around',
  sub: 'The menu, the top bar, light and dark',
  article: 'getting-around',
  steps: [
    {
      title: 'Your menu',
      text: 'Every place you can go is here. You only see what your job needs.',
      page: portal === 'clinic' ? '/clinic' : '/admin/clinics',
      target: 'nav',
    },
    {
      title: portal === 'clinic' ? 'Your clinic' : 'The platform',
      text:
        portal === 'clinic'
          ? 'The clinic you are signed in to. Everything you see belongs to it.'
          : 'You are in the platform portal, where clinics are run from.',
      target: 'place',
    },
    { title: 'Light or dark', text: 'Switch to dark at night or in a bright room. This device remembers your choice.', target: 'theme' },
    { title: 'I’m always here', text: 'Press Ask Pip any time to take one part of this tour again, or to read the manual.', target: 'guide' },
    { title: 'Signing out', text: 'Sign out when you leave a shared computer. Everyone is signed out after 12 hours anyway.', target: 'sign-out' },
  ],
});

const account: Section = {
  id: 'account',
  title: 'Your account',
  sub: 'Password and two-step sign in',
  article: 'your-account',
  steps: [
    {
      title: 'Your details',
      text: 'Your name, email, job and clinic. Ask your manager if any of it is wrong.',
      page: '/clinic/account',
      target: 'account-facts',
    },
    {
      title: 'Change your password',
      text: 'Type your current password, then the new one. You may be asked for a code from your app or your email.',
      target: 'password',
    },
    { title: 'Two-step sign in', text: 'Adds a 6-digit code from a phone app each time you sign in, so a stolen password is not enough.', target: 'two-step' },
  ],
};

const bookings: Section = {
  id: 'bookings',
  title: 'Bookings',
  sub: 'Book by phone or at the counter',
  article: 'book-a-patient',
  steps: [
    {
      title: 'Find a booking',
      text: 'One day at a time, or every day. Search by patient or booking number.',
      page: '/clinic/bookings',
      target: 'bookings-filters',
    },
    {
      title: 'Every booking',
      text: 'Each line shows the number, the patient and where they are now. Open one to move it, cancel it or mark them arrived.',
      target: 'bookings-list',
    },
    { title: 'Book a patient', text: 'For a phone call or someone at the counter. I’ll show you the booking page next.', target: 'new-booking' },
    {
      title: '1. The patient',
      text: 'Search by name, phone or patient number. Not there yet? Press New patient and add them on the spot.',
      page: '/clinic/bookings/new',
      target: 'booking-patient',
    },
    { title: '2. The time', text: 'Pick one of the doctor’s sessions. Each shows the time and how full it is.', target: 'booking-time' },
    {
      title: '3. Details',
      text: 'Say whether they phoned or walked in, then Review booking and Book now. They get the next number, and a text if your clinic sends them.',
      target: 'booking-details',
    },
  ],
};

const patients = (job: 'desk' | 'doctor' | 'cashier'): Section => ({
  id: 'patients',
  title: job === 'doctor' ? 'Your patients' : 'Patients',
  sub: job === 'desk' ? 'Find, add, family on one number' : 'Look someone up',
  article: 'patients',
  steps: [
    {
      title: 'Find a patient',
      text:
        job === 'doctor'
          ? 'Only people booked with you or seen by you are here. Type part of a name, a phone or a patient number.'
          : 'Type part of a name, a phone number or a patient number.',
      page: '/clinic/patients',
      target: 'patient-search',
    },
    {
      title: 'Their page',
      text:
        job === 'cashier'
          ? 'Open a patient to see their bills, or to start a new bill for them.'
          : 'Open a patient to see their bookings, visits and family on the same number.',
      target: 'patients-list',
    },
    ...(job === 'desk'
      ? [
          {
            title: 'Add a patient',
            text: 'A name and a phone are enough to start. Give an age when the date of birth is not known.',
            target: 'add-patient',
          },
          { title: 'Open and closed', text: 'A closed record is kept, never deleted, and can be opened again.', target: 'patients-tabs' },
        ]
      : []),
  ],
});

const queue: Section = {
  id: 'queue',
  title: 'Sessions and the queue',
  sub: 'Start a session, call the next patient',
  article: 'run-the-queue',
  steps: [
    {
      title: 'Sessions',
      text: 'A session is one doctor’s time on one day. See them by week or by month.',
      page: '/clinic/sessions',
      target: 'sessions-view',
    },
    {
      title: 'Open a session',
      text: 'See who is booked, start it when the doctor arrives, or tell patients the doctor is late.',
      target: 'sessions-list',
    },
    {
      title: 'The live queue',
      text: 'On a session’s queue, the big number is the patient being seen. One button calls the next person.',
      page: '/clinic',
      follow: { target: 'today', match: '/queue' },
      target: 'queue-now',
    },
    {
      title: 'Waiting',
      text: 'People who have arrived, in order. Use the three dots to skip someone who stepped out, or put them on hold.',
      target: 'queue-waiting',
    },
    { title: 'Not arrived', text: 'Booked but not here yet. Press Arrived when they come in, and they join the line.', target: 'queue-expected' },
    { title: 'Walk-ins', text: 'Book someone straight into this session without leaving the queue.', target: 'queue-book' },
  ],
};

const cashier: Section = {
  id: 'cashier',
  title: 'Waiting to pay',
  sub: 'Who is ready to be billed',
  article: 'make-a-bill',
  steps: [
    {
      title: 'Waiting to pay',
      text: 'When the doctor finishes, the patient appears here by themselves. Earlier shows anyone not billed in the last 60 days.',
      page: '/clinic/cashier',
      target: 'cashier-tabs',
    },
    {
      title: 'Start a bill',
      text: 'Open a name. The bill starts with anything your manager set to be added to every visit, such as the doctor’s fee.',
      target: 'cashier-list',
    },
    { title: 'A bill without a visit', text: 'For medicine or a test when there was no booking. Choose the patient first.', target: 'new-bill' },
  ],
};

const till: Section = {
  id: 'till',
  title: 'Making a bill and taking payment',
  sub: 'Add items, take the money, print',
  article: 'make-a-bill',
  steps: [
    {
      title: 'Add items',
      text: 'Press a service to add it to the bill. Search when the list is long.',
      page: '/clinic/cashier',
      follow: { target: 'cashier-list', match: '/clinic/cashier/bill' },
      target: 'till-services',
    },
    { title: 'The bill', text: 'Change how many, or the price when it is asked for each time. The total updates as you go.', target: 'till-lines' },
    {
      title: 'Take the money',
      text: 'Choose cash, card or bank transfer. For cash, type what was handed over and the change is worked out for you.',
      target: 'till-pay',
    },
    {
      title: 'Receipt',
      text: 'After paying, print the receipt. Keep for later saves the bill without payment, to finish another time.',
      target: 'till-pay',
    },
  ],
};

const bills = (manager: boolean): Section => ({
  id: 'bills',
  title: 'Bills, payments and refunds',
  sub: manager ? 'Find a bill, give money back' : 'Find a bill or a payment',
  article: 'bills-and-refunds',
  steps: [
    { title: 'Every bill', text: 'Search by patient or bill number, or show bills by their status.', page: '/clinic/bills', target: 'bills-filters' },
    { title: 'Open a bill', text: 'See what was charged and paid, print it again, or take what is still owed.', target: 'bills-list' },
    { title: 'Payments', text: 'Every payment taken, how and by whom. Handy at closing time.', target: 'bills-tabs' },
    ...(manager
      ? [
          {
            title: 'Giving money back',
            text: 'From a bill’s page you can give money back, reduce the bill or cancel it. Each needs a reason and stays in the history.',
          },
        ]
      : []),
  ],
});

const reports = (manager: boolean): Section => ({
  id: 'reports',
  title: 'Reports',
  sub: manager ? 'How the clinic is doing' : 'Money taken and bills',
  article: 'reports',
  steps: [
    {
      title: 'Your reports',
      text: manager
        ? 'An overview, then one report for each question: money, bills, bookings, patients and doctors.'
        : 'Money taken and bills, for any days you choose.',
      page: manager ? '/clinic/reports' : '/clinic/reports/money',
      target: 'report-tabs',
    },
    { title: 'Choose the days', text: 'Pick a period, or your own from and to dates. Everything below follows.', target: 'report-days' },
    {
      title: 'Take it with you',
      text: 'Download it for Excel, as a CSV file, or print it.',
      page: '/clinic/reports/money',
      target: 'report-download',
    },
  ],
});

const today: Section = {
  id: 'today',
  title: 'Today at a glance',
  sub: 'Money and sessions on Home',
  article: 'home',
  steps: [
    { title: 'Money today', text: 'Taken today, and how: cash, card and bank transfer.', page: '/clinic', target: 'money' },
    { title: 'Today’s sessions', text: 'Every doctor’s session today. Open one that is running to see its queue.', target: 'today' },
  ],
};

const doctors: Section = {
  id: 'doctors',
  title: 'Doctors and their hours',
  sub: 'Add a doctor, set the week',
  article: 'doctors',
  steps: [
    {
      title: 'Add a doctor',
      text: 'Their name, registration and SLMC number. Bookings can start once they have weekly hours.',
      page: '/clinic/doctors',
      target: 'add-doctor',
    },
    { title: 'Each doctor’s page', text: 'Weekly hours, papers and sign in are all on the doctor’s own page.', target: 'doctors-list' },
    {
      title: 'Weekly hours',
      text: 'Set the days and hours once, and sessions are made for as far ahead as you choose.',
      page: '/clinic/doctors',
      follow: { target: 'doctors-list', match: '/clinic/doctors/' },
      target: 'doctor-schedule',
    },
    { title: 'Papers', text: 'Check their registration, then mark it checked. Until then they cannot sign notes.', target: 'doctor-papers' },
    { title: 'Sign in', text: 'Invite the doctor by email so they can see their queue and write notes.', target: 'doctor-sign-in' },
  ],
};

const team: Section = {
  id: 'team',
  title: 'Your team',
  sub: 'Invite and look after staff',
  article: 'your-team',
  steps: [
    {
      title: 'Invite someone',
      text: 'Type their email and pick their job. Send them the link: it works once, for 48 hours.',
      page: '/clinic/staff',
      target: 'invite',
    },
    {
      title: 'Your people',
      text: 'Remove someone who left, make a new password link, or turn off two-step sign in when they lose their phone. Support helps doctors with these.',
      target: 'people',
    },
  ],
};

const settings: Section = {
  id: 'settings',
  title: 'Prices and settings',
  sub: 'Clinic details, prices, bills',
  article: 'settings',
  steps: [
    {
      title: 'Settings',
      text: 'Clinic details, prices, bills, the patient notice and your data, each on its own tab.',
      page: '/clinic/settings',
      target: 'settings-tabs',
    },
    { title: 'Your clinic', text: 'The name, address and phone printed on prescriptions, bills and receipts.', target: 'clinic-details' },
    {
      title: 'Prices',
      text: 'Add each service with its price. A price of 0 means the cashier types it each time.',
      page: '/clinic/settings/prices',
      target: 'add-price',
    },
    { title: 'Your price list', text: 'Open one to change it, or hide one you no longer use.', target: 'prices-list' },
  ],
};

const messages: Section = {
  id: 'messages',
  title: 'Messages (SMS)',
  sub: 'What patients are told, and when',
  article: 'messages',
  steps: [
    {
      title: 'Texts to patients',
      text: 'Every SMS sent for a booking, a change, a turn that is near, or a late doctor.',
      page: '/clinic/messages',
      target: 'messages-tabs',
    },
    { title: 'History', text: 'Open a message to see whether it arrived, and send it again if it did not.', target: 'messages-list' },
    {
      title: 'Choose what is sent',
      text: 'Turn each kind of message on or off, and say how many people before them counts as near.',
      page: '/clinic/messages/settings',
      target: 'sms-when',
    },
  ],
};

const data: Section = {
  id: 'data',
  title: 'Your data',
  sub: 'Download everything',
  article: 'your-data',
  steps: [
    {
      title: 'Your data',
      text: 'Download all of it as spreadsheets whenever you like. The whole system is also backed up every night.',
      page: '/clinic/settings/backup',
      target: 'download-data',
    },
  ],
};

const day: Section = {
  id: 'day',
  title: 'Your day',
  sub: 'Today’s sessions and unsigned notes',
  article: 'doctor-day',
  steps: [
    { title: 'Your sessions today', text: 'Open one to see your queue.', page: '/clinic', target: 'my-sessions' },
    { title: 'Not signed yet', text: 'Notes you started but did not sign show up here until you finish them.', target: 'unsigned' },
    { title: 'Your calendar', text: 'Your sessions for the week or the month.', target: 'nav-calendar' },
  ],
};

const seeing: Section = {
  id: 'seeing',
  title: 'Seeing a patient',
  sub: 'Your queue, call the next one',
  article: 'doctor-queue',
  steps: [
    {
      title: 'Your queue',
      text: 'The big number is who is with you. Call next brings the next patient in.',
      page: '/clinic',
      follow: { target: 'my-sessions', match: '/queue' },
      target: 'queue-now',
    },
    { title: 'See patient', text: 'Opens their notes, with allergies at the top.', target: 'queue-actions' },
    { title: 'Who is waiting', text: 'Everyone who has arrived, in order.', target: 'queue-waiting' },
  ],
};

const notes: Section = {
  id: 'notes',
  title: 'Notes, readings and prescriptions',
  sub: 'Write the visit',
  article: 'write-notes',
  steps: [
    {
      title: 'Allergies first',
      text: 'Always at the top. Add one the moment you hear of it; you are warned if a medicine may clash.',
      page: '/clinic',
      follow: { target: 'unsigned', match: '/clinic/visits/' },
      target: 'allergies',
    },
    { title: 'Readings', text: 'Pressure, pulse, temperature, weight and more. Save them each time you take them.', target: 'readings' },
    { title: 'Notes save themselves', text: 'Write in any order. Everything is saved while you type, even if the connection drops.', target: 'notes' },
    { title: 'Medicines', text: 'Name, dose, how often and for how long. Common choices appear as you type.', target: 'medicines' },
  ],
};

const signing: Section = {
  id: 'signing',
  title: 'Signing and later notes',
  sub: 'Finish the visit',
  article: 'sign-and-later-notes',
  steps: [
    {
      title: 'Sign and finish',
      text: 'Signing locks the notes and prescription for good, and the patient goes to the cashier.',
      page: '/clinic',
      follow: { target: 'unsigned', match: '/clinic/visits/' },
      target: 'sign',
    },
    { title: 'Your papers', text: 'You can write notes straight away, but you can only sign once your manager has checked your papers.' },
    { title: 'Later notes', text: 'A signed note never changes. To add something, open the visit and write a later note. It is kept with the time.' },
  ],
};

const calendar: Section = {
  id: 'calendar',
  title: 'Calendar',
  sub: 'Your sessions ahead',
  article: 'doctor-day',
  steps: [
    { title: 'Week or month', text: 'Move between weeks or months to see what is coming.', page: '/clinic/calendar', target: 'calendar-view' },
    { title: 'Your sessions', text: 'Your manager sets your hours. Ask them to change or cancel a session.', target: 'calendar-list' },
  ],
};

const clinics: Section = {
  id: 'clinics',
  title: 'Approving clinics',
  sub: 'New requests and running clinics',
  article: 'approve-clinics',
  steps: [
    {
      title: 'New requests',
      text: 'Clinics that registered and are waiting for you. Check the details, then approve or reject.',
      page: '/admin/clinics',
      target: 'clinic-tabs',
    },
    {
      title: 'Approve',
      text: 'Approving gives the clinic its own private space, and its manager can sign in straight away.',
      target: 'requests',
    },
    { title: 'Running clinics', text: 'Under Clinics you can suspend a clinic, or help a manager or doctor who cannot sign in.', target: 'clinic-tabs' },
  ],
};

const sms: Section = {
  id: 'sms',
  title: 'SMS',
  sub: 'Who may send, and the SMS company',
  article: 'platform-sms',
  steps: [
    {
      title: 'SMS',
      text: 'Use: which clinics may send texts. Set up: the SMS company account, or practice mode that makes messages without sending.',
      page: '/admin/sms',
      target: 'sms-tabs',
    },
  ],
};

const backups: Section = {
  id: 'backups',
  title: 'Backups',
  sub: 'Nightly copies of everything',
  article: 'platform-backups',
  steps: [
    {
      title: 'Backups',
      text: 'Every clinic and account in one locked file, made each night. Download one, or make one now.',
      page: '/admin/backups',
      target: 'backups-list',
    },
  ],
};

const lists: Section = {
  id: 'lists',
  title: 'Lists',
  sub: 'Choices clinics pick from',
  article: 'platform-lists',
  steps: [{ title: 'Lists', text: 'Specialities, qualifications and relationships that clinics choose from.', page: '/admin/lists', target: 'lists' }],
};

export const TOURS: Record<GuideScope, Section[]> = {
  RECEPTIONIST: [around('clinic'), bookings, patients('desk'), queue, account],
  DOCTOR: [around('clinic'), day, seeing, notes, signing, calendar, patients('doctor'), account],
  CASHIER: [around('clinic'), cashier, till, bills(false), reports(false), patients('cashier'), account],
  MANAGER: [
    around('clinic'),
    today,
    bookings,
    patients('desk'),
    queue,
    cashier,
    till,
    bills(true),
    doctors,
    team,
    settings,
    messages,
    reports(true),
    data,
    account,
  ],
  ADMIN: [around('admin'), clinics, sms, backups, lists],
};

export const sectionOf = (scope: GuideScope, id: string) => TOURS[scope].find((s) => s.id === id);

/** About 15 seconds a step, rounded up to whole minutes. */
export const minutes = (s: Section | Section[]) => Math.max(1, Math.round(([] as Section[]).concat(s).reduce((n, x) => n + x.steps.length, 0) / 4));
