# QA guide

Dr Cliniq runs clinics and dispensaries: bookings, live queue, consultation, prescriptions, billing and reports.
It is one Next.js program. The same code serves the screens (frontend) and does the work behind them (backend), so it is started once.

## What you received

| File                    | What it is                                                         |
| ----------------------- | ------------------------------------------------------------------ |
| `drcliniq-full.zip`     | Everything. **This is the one to run.**                            |
| `drcliniq-frontend.zip` | Screens only: pages, components, styles, images. For reading.      |
| `drcliniq-backend.zip`  | Server only: rules, database, worker, scripts, tests. For reading. |

## Start it

Needs Node 24 and Docker Desktop (running). Ports 3000 and 5440 must be free.

    npm ci
    npm run setup
    npm run db:up
    npm run db:migrate
    npm run seed      # busy made-up clinics with 3 months of history; prints the accounts
    npm run dev       # http://localhost:3000

Clinic sign in: `/sign-in`. Platform sign in: `/admin/sign-in` (you set up two-step sign in with an authenticator app).
Run `npm run seed -- --fresh` to start the sample again (`npm run demo` makes a small, empty clinic). To wipe everything: `docker compose down -v`, then start from `db:up`.

Use a computer that does not already run Dr Cliniq: a second copy would share its database.

Use made-up people only. SMS is off; in Admin, SMS, Set up, choose **Practice** to see messages being made without sending any.

## Automatic checks

    npm run typecheck && npm run lint && npm test
    npm run test:integration
    npm run build && npm run test:e2e     # needs Google Chrome
    npm run backup -- drill               # backs up, restores, compares

## Who may do what

| Action                                    | Admin | Manager | Doctor          | Cashier | Receptionist | Patient link |
| ----------------------------------------- | ----- | ------- | --------------- | ------- | ------------ | ------------ |
| Approve and suspend clinics, SMS, backups | Yes   |         |                 |         |              |              |
| Doctors, schedules, staff, settings       |       | Yes     |                 |         |              |              |
| Patients and bookings                     |       | Yes     | Own, read only  | Read    | Yes          |              |
| Run the queue                             |       | Yes     | Own session     |         | Yes          |              |
| Write and sign notes, prescriptions       |       |         | Own, if checked |         |              |              |
| Read signed notes                         |       | Yes     | Own patients    |         |              |              |
| Allergies                                 |       | Read    | Yes             |         | Read         |              |
| Print signed prescriptions                |       | Yes     | Yes             | Yes     |              |              |
| Take payment, print bills                 |       | Yes     |                 | Yes     |              |              |
| Give money back, credit, cancel bills     |       | Yes     |                 |         |              |              |
| Money and bills reports                   |       | Yes     |                 | Yes     |              |              |
| All other reports, overview               |       | Yes     |                 |         |              |              |
| Download all clinic data                  |       | Yes     |                 |         |              |              |
| See queue place and wait                  |       |         |                 |         |              | Yes          |

Try every "empty" cell by typing the address. You should land on Home or sign in, never on the page.

## What to test

**Joining.** Register a clinic; approve, reject and suspend it; invite staff and a doctor; used, cancelled and expired links; two-step sign in and recovery codes; forgotten passwords; removed staff.

**Desk.** A walk-in is marked as arrived at once; same person twice, families on one phone, child with guardian, no phone; schedules and extra sessions; full session; booking, moving and cancelling; two people booking the last place at once.

**Queue.** Arrive, call, recall, hold, skip, no-show, late doctor, pause, close; patient's tracking link on a phone; losing and regaining connection.

**Doctor.** Unchecked papers cannot sign; a medicine that looks like a recorded allergy needs a tick before signing; notes save while typing and survive a lost connection; two tabs; readings; allergies; sign; later note; replace and cancel a prescription; print with the SLMC number only when checked.

**Money.** Standard fees; price asked each time; discounts allowed and not; change; card reference; double press; lost connection while charging; save for later; part payment; give back; credit; cancel; VAT on and off; receipt on an 80 mm printer; every report against what you took; Excel and CSV files.

**Backups.** Back up now; download with a wrong and a right password; stop the worker and read the warning; the manager's own download; restore with BACKUP.md.

**Guide.** Pip's welcome appears once per person and job, and "Not now" is remembered on another device; take each section from Guide; Skip, Escape and the browser's Back button end the tour; a tour carries on across pages and a reload; steps whose screen is empty today are explained in words; "Show me with Pip" from a manual page; search; the printed booklet; reduced motion.

**Every screen.** Phone, tablet and desktop; light and dark; keyboard only; screen reader; 200% zoom; slow phone; Sinhala and Tamil names; long names; empty lists.

## Known and expected

- English only. Sinhala and Tamil are planned.
- Live SMS has not been tried with a real account. Delivery reports depend on the SMS company.
- Email works only after SMTP settings are added. Until then links are copied by hand.
- Patients do not sign in; they use the tracking link.
- Privacy notice and terms are drafts, and say so. Contact details are still to be added.
- Not yet reviewed by a clinician, an accountant or a lawyer. Never use real patients.

## Reporting a problem

Say: who you were signed in as, the address, what you did step by step, what happened, what you expected, phone or browser, and a screenshot without real names. Mark it **Critical** (wrong money or medical data, someone sees what they should not, data lost), **High** (work cannot continue), **Medium** or **Low**.
