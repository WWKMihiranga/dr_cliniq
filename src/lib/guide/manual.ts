import type { GuideScope } from '@/server/db/types';
import type { Article, Group } from './types';

/**
 * The manual. Every sentence was checked against the screens it describes: change it when they change.
 * Each article lists who can do what it describes, so nobody reads about a page they cannot open.
 */
const DESK: GuideScope[] = ['RECEPTIONIST', 'MANAGER'];
const MONEY: GuideScope[] = ['CASHIER', 'MANAGER'];
const CLINIC: GuideScope[] = ['RECEPTIONIST', 'DOCTOR', 'CASHIER', 'MANAGER'];

export const ARTICLES: Article[] = [
  {
    slug: 'getting-around',
    title: 'Getting around',
    group: 'Start here',
    for: [...CLINIC, 'ADMIN'],
    lead: 'The menu shows only what your job needs. On a phone it sits at the bottom of the screen; on a bigger screen, down the left side.',
    steps: [
      ['Pick a place from the menu.', 'On a phone, More holds the places that do not fit in the bar.'],
      ['Switch between light and dark', 'with the sun or moon at the top. This device remembers your choice.'],
      ['Press Ask Pip', 'at the top whenever you are unsure. Take one part of the tour again, or come back to this manual.'],
      ['Sign out', 'when you leave a shared computer. Everyone is signed out after 12 hours anyway.'],
    ],
    tour: 'around',
  },
  {
    slug: 'your-account',
    title: 'Your account and password',
    group: 'Start here',
    for: CLINIC,
    lead: 'My account shows your name, email, job and clinic. Ask your manager if any of it is wrong.',
    steps: [
      ['To change your password,', 'type the one you use now, then the new one. You may be asked for a code from your app or your email.'],
      ['Use a strong password:', 'at least 10 characters, with a capital letter, a small letter, a number and a symbol.'],
      [
        'Turn on two-step sign in.',
        'Each time you sign in you also type a 6-digit code from an authenticator app on your phone, so a stolen password is not enough. Managers must have it on: the first sign in asks them to set it up.',
      ],
      ['Keep your recovery codes', 'somewhere safe. Each one works once, in place of the code from your phone.'],
    ],
    notes: ['Forgot your password? Ask your manager for a new password link. They make it on their Staff page. Doctors and managers: please contact support.'],
    tour: 'account',
  },
  {
    slug: 'home',
    title: 'Home: today at a glance',
    group: 'Start here',
    for: ['MANAGER'],
    lead: 'Home shows the money taken today and every doctor’s session today.',
    steps: [
      ['Money today', 'is split into cash, card and bank transfer.'],
      ['Today’s sessions', 'show the time, the doctor, how full each one is and whether it has started. Open one that is running to see its queue.'],
    ],
    tour: 'today',
  },

  {
    slug: 'book-a-patient',
    title: 'Book a patient',
    group: 'Front desk',
    for: DESK,
    lead: 'For a phone call or someone at the counter. A booking puts the patient into one doctor’s session and gives them a queue number.',
    steps: [
      ['Press New booking.', 'It is on Home and on Bookings.'],
      ['Find the patient', 'by name, phone or patient number. Not there yet? Press New patient and add them on the spot.'],
      ['Pick a session.', 'Each shows the doctor, the time and how many places are left.'],
      ['Say how they booked:', 'Phone call, or Walked in. Someone who walked in is marked as arrived straight away.'],
      ['Review booking, then Book now.', 'Give the patient the queue number on the screen.'],
    ],
    notes: ['If your clinic sends texts, the patient gets one with the number and a link that shows how near their turn is.'],
    tour: 'bookings',
  },
  {
    slug: 'change-a-booking',
    title: 'Move or cancel a booking',
    group: 'Front desk',
    for: DESK,
    lead: 'Open the booking from Bookings: search by patient or booking number, for one day or every day.',
    steps: [
      ['Arrived', 'puts the patient into the line for their doctor.'],
      ['Move booking', 'to another session. They get a new queue number.'],
      ['Cancel booking,', 'with a reason if there is one. The place is freed for someone else.'],
    ],
    notes: ['When a text about a change could not reach the patient, the booking says so. Please phone them.'],
    tour: 'bookings',
  },
  {
    slug: 'patients',
    title: 'Patients',
    group: 'Front desk',
    for: CLINIC,
    lead: 'Every patient has one record with their own patient number, kept for as long as the clinic keeps records.',
    steps: [
      ['Find someone', 'by typing part of a name, a phone number or a patient number.'],
      ['Open their page', 'to see their details, bookings, bills, visits and messages. Same phone lists the family members who share a number.'],
      ['Add a patient', '(front desk and managers). A name and a phone are enough to start. Give an age when the date of birth is not known.'],
      ['For a child,', 'open More details and add the guardian’s name, mobile and how they are related.'],
    ],
    notes: [
      'A record is never deleted. Close it when it is no longer needed: it moves to Closed and can be opened again.',
      'Every change to a record is kept in its history, with who made it.',
    ],
    tour: 'patients',
  },

  {
    slug: 'run-the-queue',
    title: 'Sessions and the queue',
    group: 'The queue',
    for: DESK,
    lead: 'A session is one doctor’s time on one day. Its queue shows who is with the doctor, who is waiting and who has not come yet.',
    steps: [
      ['Open the session', 'from Sessions, or from Home for today.'],
      ['Start session', 'when the doctor arrives. The queue opens.'],
      ['Call next', 'brings the next patient in. The big number is the one with the doctor now.'],
      ['Arrived', 'next to someone who was booked puts them into the line.'],
      ['The three dots', 'on a waiting patient: Not here, skip for now, or Put on hold.'],
      ['Book a walk-in', 'straight into this session from the queue.'],
      ['End session', 'when the doctor has finished for the day.'],
    ],
    notes: ['The queue updates by itself. You never need to refresh the page.'],
    tour: 'queue',
  },
  {
    slug: 'late-or-cancelled',
    title: 'When the doctor is late, or cannot come',
    group: 'The queue',
    for: DESK,
    lead: 'Keep patients informed from the session’s own page.',
    steps: [
      ['Doctor is late:', 'give the reason and a new time if you know it. Patients get a text if your clinic sends them.'],
      ['Cancel session', '(managers only): its bookings are cancelled too.'],
      ['Phone these patients:', 'after a cancellation, the session lists everyone no text could reach.'],
    ],
  },

  {
    slug: 'doctor-day',
    title: 'Your day and your calendar',
    group: 'Doctors',
    for: ['DOCTOR'],
    lead: 'Home shows your sessions today and any notes you have not signed yet.',
    steps: [
      ['Open a session', 'to see your queue.'],
      ['Not signed yet', 'lists visits you started but did not finish. Open one to sign it.'],
      ['Calendar', 'shows your sessions by week or by month.'],
    ],
    notes: ['Your manager sets your hours. Ask them to change or cancel a session.'],
    tour: 'day',
  },
  {
    slug: 'doctor-queue',
    title: 'Seeing your patients',
    group: 'Doctors',
    for: ['DOCTOR'],
    lead: 'Your queue shows who is with you and who is waiting, in order.',
    steps: [
      ['Call next', 'brings the next patient in.'],
      ['See patient', 'opens their notes, with allergies at the top.'],
    ],
    tour: 'seeing',
  },
  {
    slug: 'write-notes',
    title: 'Notes, readings and prescriptions',
    group: 'Doctors',
    for: ['DOCTOR'],
    lead: 'Everything about the visit is on one page. Write in any order.',
    steps: [
      ['Allergies first.', 'They are always at the top. Add one the moment you hear of it; you are warned if a medicine may clash.'],
      ['Readings:', 'pressure, pulse, temperature, oxygen, weight, height and breathing. Save them each time you take them.'],
      ['Notes', 'save themselves while you type, even if the connection drops.'],
      ['Medicines:', 'name, strength, dose, how often and for how long. Common choices appear as you type.'],
    ],
    tour: 'notes',
  },
  {
    slug: 'sign-and-later-notes',
    title: 'Signing, and adding later',
    group: 'Doctors',
    for: ['DOCTOR'],
    lead: 'Signing finishes the visit.',
    steps: [
      ['Sign', 'locks the notes and prescription for good. The patient goes to the cashier.'],
      ['To add something later,', 'open the visit and write a later note. It is kept with the time, and the signed note never changes.'],
    ],
    notes: ['You can write notes straight away, but you can sign only once your manager has checked your registration papers.'],
    tour: 'signing',
  },

  {
    slug: 'make-a-bill',
    title: 'Make a bill and take payment',
    group: 'Money',
    for: MONEY,
    lead: 'When the doctor signs, the patient appears on Cashier under Waiting to pay.',
    steps: [
      ['Open their name.', 'The bill starts with anything your manager set to be added to every visit, such as the doctor’s fee.'],
      ['Add items', 'by pressing a service. Search when the list is long.'],
      ['Change how many,', 'or the price when it is asked for each time. The total updates as you go.'],
      ['Choose how they pay:', 'cash, card or bank transfer. For cash, type what was handed over and the change is worked out.'],
      ['Print the receipt.', 'Keep for later saves the bill without payment, to finish another time.'],
    ],
    notes: [
      'Another patient makes a bill without a visit, such as medicine or a test. Choose the patient first.',
      'Earlier, on Cashier, shows visits from the last 60 days that were never billed.',
    ],
    tour: 'till',
  },
  {
    slug: 'bills-and-refunds',
    title: 'Bills, payments and refunds',
    group: 'Money',
    for: MONEY,
    lead: 'Bills lists every bill; Payments lists every payment taken, how and by whom.',
    steps: [
      ['Find a bill', 'by patient or bill number, or show bills by their status.'],
      ['Open it', 'to see what was charged and paid, print it again, or take what is still owed.'],
      ['Give money back', '(managers): from a payment on the bill, with a reason.'],
      ['Reduce the bill', '(managers): issues a credit note, with a reason.'],
      ['Cancel bill', '(managers): only before anything is paid or reduced. The number is kept and marked as cancelled.'],
    ],
    notes: ['Nothing is ever deleted. Every change stays in the bill’s history.'],
    tour: 'bills',
  },
  {
    slug: 'reports',
    title: 'Reports',
    group: 'Money',
    for: MONEY,
    lead: 'Cashiers see Money taken and Bills. Managers also see bookings, patients, doctors and income.',
    steps: [
      ['Pick a report', 'from the tabs at the top.'],
      ['Choose the days:', 'a period, or your own from and to dates. Everything below follows.'],
      ['Take it with you:', 'download it for Excel, as a CSV file, or print it.'],
    ],
    tour: 'reports',
  },

  {
    slug: 'doctors',
    title: 'Doctors and their hours',
    group: 'Running the clinic',
    for: ['MANAGER'],
    lead: 'Patients can be booked with a doctor once the doctor has weekly hours.',
    steps: [
      ['Add doctor:', 'their name, registration and SLMC number.'],
      ['Weekly hours:', 'set the days and times once. Sessions are made for as far ahead as you choose.'],
      ['Papers:', 'check their registration, then mark it checked. Until then they cannot sign notes.'],
      ['Sign in:', 'invite the doctor by email so they can see their queue and write notes.'],
    ],
    notes: ['To change or cancel a single session, open it from Sessions.'],
    tour: 'doctors',
  },
  {
    slug: 'your-team',
    title: 'Your team',
    group: 'Running the clinic',
    for: ['MANAGER'],
    lead: 'Staff lists everyone who can sign in, and invitations still waiting.',
    steps: [
      ['Invite someone:', 'type their email and pick their job. Send them the link: it works once, for 48 hours.'],
      [
        'Someone forgot their password?',
        'Make a new password link for them. For a doctor, contact support: only support can help doctors, so nobody else can sign notes in their name.',
      ],
      ['Someone lost their phone?', 'Turn off their two-step sign in, so they can set it up again. For a doctor, contact support.'],
      ['Someone left?', 'Remove them. You can bring them back later.'],
    ],
    tour: 'team',
  },
  {
    slug: 'settings',
    title: 'Prices and settings',
    group: 'Running the clinic',
    for: ['MANAGER'],
    lead: 'Clinic details, prices, bills, the patient notice and your data, each on its own tab.',
    steps: [
      ['Your clinic:', 'the name, address and phone printed on prescriptions, bills and receipts.'],
      ['Prices:', 'add each service with its price. A price of 0 means the cashier types it each time.'],
      ['Add to every visit’s bill', 'for something every visit pays, such as the doctor’s fee.'],
      ['Bills:', 'VAT, receipt messages, and whether cashiers can give discounts.'],
    ],
    notes: ['A price you no longer use can be hidden. Old bills keep the price they had.'],
    tour: 'settings',
  },
  {
    slug: 'messages',
    title: 'Messages (SMS)',
    group: 'Running the clinic',
    for: ['MANAGER'],
    lead: 'Every text sent to a patient, and the choice of what is sent.',
    steps: [
      ['Choose what is sent:', 'a booking is made, moved or cancelled, their turn is near, and the doctor is late.'],
      ['Near', 'means this many people before them.'],
      ['Open a message', 'to see whether it arrived, and send it again if it did not.'],
    ],
    tour: 'messages',
  },
  {
    slug: 'your-data',
    title: 'Your data',
    group: 'Running the clinic',
    for: ['MANAGER'],
    lead: 'All of your clinic’s data belongs to you.',
    steps: [
      ['Download it', 'from Settings as spreadsheets that open in Excel, whenever you like.'],
      ['Keep the files safe.', 'They hold medical records: keep them where only you can open them.'],
    ],
    notes: ['The whole system is also backed up every night, separately from your download.'],
    tour: 'data',
  },

  {
    slug: 'approve-clinics',
    title: 'Approving clinics',
    group: 'The platform',
    for: ['ADMIN'],
    lead: 'Clinics that register wait under New requests.',
    steps: [
      ['Check the details,', 'then approve or reject.'],
      ['Approve', 'gives the clinic its own private space. Its manager can sign in straight away.'],
      ['Under Clinics,', 'suspend a clinic and turn it back on, or help a manager or doctor who cannot sign in.'],
    ],
    tour: 'clinics',
  },
  {
    slug: 'platform-sms',
    title: 'SMS',
    group: 'The platform',
    for: ['ADMIN'],
    lead: 'Which clinics may send texts, and the SMS company account.',
    steps: [
      ['Use:', 'turn texts on or off for each clinic, and see how many each sends.'],
      ['Set up:', 'the SMS company account, or practice mode, which makes messages without sending them.'],
    ],
    tour: 'sms',
  },
  {
    slug: 'platform-backups',
    title: 'Backups',
    group: 'The platform',
    for: ['ADMIN'],
    lead: 'Every clinic and account, in one locked file, made each night.',
    steps: [
      ['Download one', 'to keep a copy off the server.'],
      ['Make one now', 'before a big change.'],
    ],
    tour: 'backups',
  },
  {
    slug: 'platform-lists',
    title: 'Lists',
    group: 'The platform',
    for: ['ADMIN'],
    lead: 'The specialities, qualifications and relationships that clinics choose from.',
    tour: 'lists',
  },

  {
    slug: 'questions',
    title: 'Common questions',
    group: 'Questions',
    for: CLINIC,
    lead: 'Quick answers to what people ask most.',
    steps: [
      ['I forgot my password.', 'Ask your manager for a new password link. Doctors and managers: please contact support.'],
      [
        'I lost the phone with my code app.',
        'Use a recovery code, or ask your manager to turn off your two-step sign in. Doctors and managers: please contact support.',
      ],
      [
        'I was signed out.',
        'Everyone is signed out after 30 minutes with nothing done, and after 12 hours in any case. An open queue screen keeps you signed in. Sign in again: nothing you saved is lost.',
      ],
      ['The screen looks out of date.', 'Queues and lists update by themselves. If the connection dropped, it catches up when it comes back.'],
      ['I cannot see a page someone mentioned.', 'You see only what your job needs. Ask your manager.'],
    ],
  },
];

export const GROUPS: Group[] = ['Start here', 'Front desk', 'The queue', 'Doctors', 'Money', 'Running the clinic', 'The platform', 'Questions'];

export const articlesFor = (scope: GuideScope) => ARTICLES.filter((a) => a.for.includes(scope));
export const articleFor = (scope: GuideScope, slug: string) => articlesFor(scope).find((a) => a.slug === slug);
