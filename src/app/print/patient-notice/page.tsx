import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { PrintButton } from '@/components/print-button';
import { brand } from '@/config/brand';
import { legal, legalReady } from '@/config/legal';
import { requireClinic } from '@/server/auth/session';
import { readSettings } from '@/server/billing/settings';

export const metadata: Metadata = { title: 'Patient notice', robots: { index: false } };

/** The clinic's own notice, with what Schedule V of the Personal Data Protection Act asks for, on one A4 page. */
export default async function Page() {
  const user = await requireClinic('MANAGER');
  const s = await readSettings(user);
  if (!s.address || !s.contact) redirect('/clinic/settings/notice');
  const name = s.display_name || user.clinicName;
  const ask = s.privacy_contact || 'the manager';
  const qr = await QRCode.toDataURL(`${process.env.APP_URL}/privacy#patients`, { margin: 0, width: 240 });
  const parts: [string, React.ReactNode][] = [
    [
      'What we write down',
      'Your name, age, sex, address and phone. Your bookings and visits. Your health: allergies, readings, doctor’s notes and prescriptions. Your bills and payments. For a child, a parent or guardian’s name and phone.',
    ],
    [
      'Why',
      'To diagnose, care for and treat you and manage the clinic’s health services; to take payment for the service you asked for; and to keep the records the law requires. We send messages about your booking and turn, not advertising.',
    ],
    [
      'Must you give it?',
      'We need these details to book and treat you and to bill you. Without them we may not be able to. If something is optional, we say so.',
    ],
    [
      'Who sees it',
      `Only our staff, and only what their job needs. ${brand.company} keeps the system, ${brand.name}, for us and follows our instructions. An SMS company receives your phone number and the message. Courts and authorities, when the law requires. We never sell it.`,
    ],
    [
      'Where',
      legal.dataKeptIn
        ? `The system and its backups are kept in ${legal.dataKeptIn}${legal.dataKeptIn === 'Sri Lanka' ? '.' : ', with the protection the law asks for.'}`
        : 'The country where the system is kept is to be added before launch.',
    ],
    ['How long', s.records_kept || 'As long as your care and the law require. Ask us if you want to know more.'],
    [
      'What you can ask for',
      'In writing: to see what we hold; to correct it; to withdraw consent you gave, without changing what was already done; to stop some uses; or to erase it where the law allows. Medical and payment records often have to be kept. It is free, and we answer within one month. If we need longer we tell you, and it is never more than three months. A parent or guardian can ask for a child. No decision about you is made only by a computer.',
    ],
    [
      'If you are not happy',
      'Talk to us first. You can appeal or complain to the Data Protection Authority, First Floor, Block 5, BMICH, Bauddhaloka Mawatha, Colombo 07. Phone 011 269 7241, info@dpa.gov.lk.',
    ],
  ];
  return (
    <main data-theme="light" className="sheet-a4 mx-auto min-h-dvh max-w-3xl bg-white px-5 py-8 text-black sm:px-10 print:text-[0.875rem] print:leading-snug">
      <PrintButton />
      <header className="border-b-2 border-black pb-3">
        <p className="text-lg font-bold break-words print:text-base print:leading-snug">{name}</p>
        <h1 className="mt-1 text-3xl print:text-2xl">Your information and your rights</h1>
      </header>
      {legalReady() ? null : <p className="mt-3 border-2 border-black p-1.5 text-center font-bold">DRAFT: not yet approved by a lawyer</p>}
      <p className="mt-3">
        <b>This clinic is responsible for your information.</b> To ask about it, speak to {ask}.
        <span className="block whitespace-pre-line">{[s.address.replaceAll('\n', ', '), s.contact].join('\n')}</span>
      </p>
      <dl className="mt-4 grid gap-x-5 gap-y-1 max-sm:[&_dt]:mt-2 sm:gap-y-2.5 print:gap-y-1.5 sm:grid-cols-[9.5rem_minmax(0,1fr)] print:grid-cols-[8.5rem_minmax(0,1fr)]">
        {parts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-bold">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <footer className="mt-5 flex items-center gap-4 border-t border-black pt-4 print:mt-3 print:pt-3">
        {/* biome-ignore lint/performance/noImgElement: a small picture made on our server for printing */}
        <img src={qr} alt="Code to open the privacy notice on a phone" className="size-20" />
        <p className="text-sm">
          Scan to read how the system keeps your information. This notice follows the Personal Data Protection Act, No. 9 of 2022, as amended. Version{' '}
          {legal.version}.
        </p>
      </footer>
    </main>
  );
}
