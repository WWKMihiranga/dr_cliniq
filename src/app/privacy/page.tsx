import type { Metadata } from 'next';
import { Contact, Helpers, LegalPage, type Section } from '@/components/legal';
import { brand } from '@/config/brand';
import { legalReady } from '@/config/legal';

export const metadata: Metadata = { title: 'Privacy notice', robots: legalReady() ? undefined : { index: false } };

const sections: Section[] = [
  {
    id: 'who',
    title: 'Who is responsible',
    body: (
      <>
        <p>
          <b>For patients’ information, your clinic is responsible.</b> It decides what to record and why. In the Personal Data Protection Act it is the
          controller. We keep the information for the clinic, follow its instructions, and are its processor.
        </p>
        <p>
          <b>For clinic accounts, we are responsible.</b> That means the details of clinic owners and staff who sign in, and of people who ask to register a
          clinic.
        </p>
        <Contact />
      </>
    ),
  },
  {
    id: 'patients',
    title: 'If you are a patient',
    body: (
      <>
        <p>Your clinic may record:</p>
        <ul>
          <li>Your name, patient number, age or date of birth, sex, address and phone numbers. For a child, a parent or guardian’s name and phone.</li>
          <li>Your bookings, your place in the queue, and when you arrived and were seen.</li>
          <li>Health information: allergies, readings such as blood pressure, the doctor’s notes, long-term conditions and prescriptions.</li>
          <li>Bills, payments and money given back. We never ask for or keep card numbers.</li>
          <li>Which messages about your booking were sent. The history shows your phone number with most digits hidden.</li>
        </ul>
        <p>
          It is used to look after you, run the clinic’s day, take payment, and keep the records the clinic must keep. The clinic tells you which legal reason
          it relies on. For health information this is usually that it is needed for your diagnosis, care or treatment by a health professional.
        </p>
        <p>Messages are about your booking, your turn or a delay. They are not advertising.</p>
        <p>
          If you do not give the details the clinic needs, it may not be able to book or treat you. Children are people under 16. Where consent is needed, a
          parent or guardian gives it.
        </p>
        <p>
          <b>Your tracking link</b> shows your number, your doctor’s name, the clinic and about how long is left. It does not show your name, phone number or
          any health information. Anyone with the link can open it, so share it only with people you trust. It stops working after your visit.
        </p>
      </>
    ),
  },
  {
    id: 'staff',
    title: 'If you work at a clinic',
    body: (
      <>
        <p>We record:</p>
        <ul>
          <li>Your name, email and job. For the clinic owner, also a mobile number and the clinic’s name and address.</li>
          <li>For doctors, the clinic also records qualifications, phone and the medical council number.</li>
          <li>Your password, in a form nobody can read back, and your two-step sign in, if you use it.</li>
          <li>When you signed in, and what you did: for example who opened a medical record, took a payment or changed a setting.</li>
          <li>Which version of the terms you agreed to, and when.</li>
        </ul>
        <p>
          We use this to give you your account (our contract with your clinic), to keep the service safe (our legitimate interest, and that of clinics and
          patients, in security and preventing fraud), and to meet the law. Without it we cannot give you an account.
        </p>
      </>
    ),
  },
  {
    id: 'see',
    title: 'Who can see it',
    body: (
      <>
        <ul>
          <li>
            People at the clinic, and only what their job needs. Receptionists see allergies and visit dates, not notes. Cashiers see signed prescriptions, not
            notes. Doctors see their own patients. Managers can read signed notes.
          </li>
          <li>Nobody at another clinic. Each clinic’s records are kept apart.</li>
          <li>A small number of our staff who keep the service running, only when needed and bound to secrecy.</li>
          <li>The SMS company, which receives your phone number and the message so it can deliver it.</li>
          <li>A court or authority, when the law requires it.</li>
        </ul>
        <p>We do not sell information, use it for advertising, or use it to train artificial intelligence.</p>
      </>
    ),
  },
  {
    id: 'where',
    title: 'Where it is kept',
    body: (
      <>
        <Helpers />
        <p>If information is kept outside Sri Lanka, the Act requires binding promises that protect it there. Ask us how this is done.</p>
      </>
    ),
  },
  {
    id: 'long',
    title: 'How long it is kept',
    body: (
      <>
        <ul>
          <li>
            Patient, medical and payment records: for as long as the clinic must or chooses to keep them. Nothing is removed by itself. When a clinic leaves,
            see the terms.
          </li>
          <li>Accounts: while you work there. The record of what was done stays as part of the clinic’s history.</li>
          <li>
            Sign-ins end after 12 hours and are removed about 30 days later. Password links and tracking links are also removed about 30 days after they end.
          </li>
          <li>The words of an SMS are removed once it is sent or cancelled. If it could not be sent they may stay with the record. The history stays.</li>
          <li>Counts that stop password guessing: about 2 days, without showing the email or address.</li>
          <li>
            Nightly backups: about 30 days. Backups made by hand: until we delete them. Something removed from the service can stay in a locked backup until
            then.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'safe',
    title: 'How it is kept safe',
    body: (
      <>
        <p>
          Separate storage for each clinic, jobs that limit what people see, two-step sign in, locked backups, and a history of who opened medical records that
          cannot be edited. Signed notes and issued bills cannot be changed afterwards. No system is perfectly safe. If something goes wrong, we tell the clinic
          without undue delay, and the Data Protection Authority and the people affected are told as the law requires.
        </p>
      </>
    ),
  },
  {
    id: 'browser',
    title: 'Cookies',
    body: (
      <>
        <p>
          One cookie keeps you signed in, for up to 12 hours. Your browser also remembers light or dark, and whether you have seen the opening animation. There
          is no advertising or visitor tracking, and nothing is loaded from other companies.
        </p>
      </>
    ),
  },
  {
    id: 'rights',
    title: 'Your rights',
    body: (
      <>
        <p>Under the Personal Data Protection Act, No. 9 of 2022, as amended, you can ask in writing to:</p>
        <ul>
          <li>know whether information about you is held, and get access to it;</li>
          <li>have wrong or missing information corrected;</li>
          <li>withdraw consent, where consent is the reason, without affecting what was done before;</li>
          <li>have it no longer used, or erased, in the cases the Act allows. Medical and payment records often have to be kept;</li>
          <li>have a person look again at a decision made only by a computer. We make no such decisions.</li>
        </ul>
        <p>
          <b>Patients, ask your clinic.</b> If you ask us, we pass it on. <b>Clinic owners and staff, ask us</b> about your account. A parent or guardian can
          ask for a child, and you can name someone in writing to ask for you. We may need to check who you are.
        </p>
        <p>
          You get an answer within one month, free. If more time is needed, you are told why within that month, and it cannot take more than three months in
          all.
        </p>
        <p>
          If you are refused or unhappy, you can appeal or complain to the{' '}
          <a className="textlink" href="https://www.dpa.gov.lk">
            Data Protection Authority
          </a>
          : First Floor, Block 5, BMICH, Bauddhaloka Mawatha, Colombo 07, 011 269 7241, info@dpa.gov.lk. Parts of the Act start on dates set by the Government.
          We follow this notice in any case.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'Changes',
    body: (
      <p>
        When this notice changes, the date at the top changes. We tell clinics before an important change. {brand.name} is in English for now; if you need help
        to understand this, ask your clinic or us.
      </p>
    ),
  },
];

export default function Page() {
  return (
    <LegalPage
      title="Privacy notice"
      lead={`What ${brand.name} knows about you, why, who sees it, and what you can ask for.`}
      sections={sections}
      other={{ href: '/terms', label: 'Read the terms' }}
    />
  );
}
