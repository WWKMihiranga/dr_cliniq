import type { Metadata } from 'next';
import Link from 'next/link';
import { Contact, Helpers, LegalPage, type Section } from '@/components/legal';
import { brand } from '@/config/brand';
import { legalReady } from '@/config/legal';

export const metadata: Metadata = { title: 'Terms', robots: legalReady() ? undefined : { index: false } };

const sections: Section[] = [
  {
    id: 'agreement',
    title: 'The agreement',
    body: (
      <>
        <p>
          These terms are between {brand.company} (“we”) and the clinic or dispensary that uses {brand.name} (“the clinic”). The person who registers confirms
          that they may agree for the clinic. Each person who joins agrees to follow the parts about using the service.
        </p>
        <p>Patients do not need an account, and these terms do not change what a clinic owes its patients.</p>
      </>
    ),
  },
  {
    id: 'service',
    title: 'What we provide',
    body: (
      <>
        <p>
          Bookings, queue, consultation notes, prescriptions, billing, messages and reports, over the internet. We may improve or change it. If a change would
          take away something important, we tell clinics first.
        </p>
        <p>We work to keep it running, but there will be times when it is not available. Keep a way to work without it, such as paper, for those times.</p>
      </>
    ),
  },
  {
    id: 'medical',
    title: 'Medical care stays with you',
    body: (
      <>
        <p>
          {brand.name} keeps records. It does not diagnose, check medicines against each other, or give medical advice, and it is not for emergencies. It warns
          when a medicine’s name looks like a recorded allergy, but it will miss some, so this never replaces the doctor’s own check. Doctors are responsible
          for what they write, prescribe and sign, and for checking allergies and records before treating anyone.
        </p>
        <p>Waiting times are estimates. Messages may be late or not arrive, so never rely on one alone for something urgent.</p>
      </>
    ),
  },
  {
    id: 'clinic',
    title: 'What the clinic must do',
    body: (
      <>
        <ul>
          <li>Give true details, and have every licence needed to run and to employ its doctors.</li>
          <li>Check doctors’ papers before marking them as checked.</li>
          <li>Give each person their own account with the right job, and remove it when they leave.</li>
          <li>Keep passwords secret, use two-step sign in where possible, and tell us at once if someone may have got in.</li>
          <li>Keep the records the law requires, for as long as it requires, and take its own copies.</li>
          <li>Make sure prices, tax settings, bills and receipts are right for it. We do not give tax or legal advice.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'use',
    title: 'What is not allowed',
    body: (
      <ul>
        <li>Opening records without a work reason, or sharing an account.</li>
        <li>Trying to see another clinic’s records, or to break, copy or overload the service. To test security, ask us first.</li>
        <li>Sending advertising or anything unlawful in messages, or putting false information in records.</li>
      </ul>
    ),
  },
  {
    id: 'data',
    title: 'Patient information',
    body: (
      <>
        <p>
          The clinic is the controller of its patients’ information and we are its processor, as the Personal Data Protection Act, No. 9 of 2022, as amended,
          uses those words. This section is the contract the Act asks for.
        </p>
        <ul>
          <li>
            <b>What and why:</b> patients’ details, bookings, health and payment information, and staff details, kept and shown to give this service, for as
            long as the clinic uses it and the return period below.
          </li>
          <li>
            <b>Instructions:</b> we use it only as the clinic instructs in writing. These terms, and what the clinic’s staff do in the service, are its
            instructions.
          </li>
          <li>
            <b>Secrecy:</b> everyone who works for us and could see it is bound to secrecy.
          </li>
          <li>
            <b>Safety:</b> we use suitable technical and organisational protection, described in the{' '}
            <Link href="/privacy#safe" className="textlink">
              privacy notice
            </Link>
            .
          </li>
          <li>
            <b>Helpers:</b> the companies below may help us. They must accept the same duties, and we answer to the clinic for them. We tell clinics before
            adding one, and a clinic that objects may leave.
          </li>
          <li>
            <b>Other countries:</b> information is kept outside Sri Lanka only with the protection the Act requires.
          </li>
          <li>
            <b>Requests:</b> we help the clinic answer its patients. The clinic must answer within the time the Act sets.
          </li>
          <li>
            <b>Problems:</b> if we learn of a breach, we tell the clinic without undue delay with what we know, so it can tell the Authority and patients.
          </li>
          <li>
            <b>Checks:</b> on written request, we give the clinic what it reasonably needs to check that we do this.
          </li>
        </ul>
        <p>
          The clinic must have a lawful reason to collect the information, tell patients about it when collecting, get consent where it is needed (a parent or
          guardian’s for someone under 16), and collect only what it needs.
        </p>
        <Helpers />
      </>
    ),
  },
  {
    id: 'leaving',
    title: 'Your data, and leaving',
    body: (
      <>
        <p>The clinic’s records belong to the clinic. A manager can download all of them at any time in Settings, Your data.</p>
        <p>The clinic can leave at any time by telling us in writing. We can end the agreement with 30 days’ written notice.</p>
        <p>
          After it ends, the clinic has 30 days to take its data. Then, on its written instruction, we return or erase it, except what the law makes us keep.
          Locked backups are removed as they reach their age, and copies made by hand within 90 days.
        </p>
        <p>
          We may suspend a clinic or person straight away to protect patients, other clinics or the service, or if bills are long unpaid. We say why, and we do
          not delete data because of a suspension.
        </p>
      </>
    ),
  },
  {
    id: 'price',
    title: 'Price',
    body: <p>The price, and the cost of SMS, are agreed in writing with each clinic before it starts. We give at least 30 days’ notice of a change.</p>,
  },
  {
    id: 'ours',
    title: 'What is ours',
    body: <p>The software, its design and the name {brand.name} are ours. The clinic may use them only to use the service.</p>,
  },
  {
    id: 'liability',
    title: 'If something goes wrong',
    body: (
      <>
        <p>
          We take reasonable care. Beyond that, and as far as the law allows, we do not promise that the service is free of faults, and we are not responsible
          for:
        </p>
        <ul>
          <li>medical decisions, or information entered wrongly;</li>
          <li>internet, power, phone, SMS or email failures outside our control;</li>
          <li>loss of profit, or loss that neither of us could reasonably expect.</li>
        </ul>
        <p>
          Our total responsibility to a clinic is limited to what it paid us in the 12 months before. Nothing here limits responsibility for death or injury
          caused by our negligence, for fraud, for our duties under the Personal Data Protection Act, or for anything the law does not let us limit.
        </p>
      </>
    ),
  },
  {
    id: 'law',
    title: 'Law and changes',
    body: (
      <>
        <p>The law of Sri Lanka applies, and its courts decide disputes. Please talk to us first.</p>
        <p>
          We tell clinics at least 30 days before an important change to these terms. A clinic that does not agree may leave before then. If one part cannot be
          enforced, the rest stays. If these terms are translated, the English text applies unless the law says otherwise.
        </p>
        <Contact />
      </>
    ),
  },
];

export default function Page() {
  return (
    <LegalPage
      title="Terms"
      lead={`The agreement between ${brand.company} and the clinics that use ${brand.name}, in plain words.`}
      sections={sections}
      other={{ href: '/privacy', label: 'Read the privacy notice' }}
    />
  );
}
