# Dr Cliniq: technical guide

A multi-clinic platform for bookings, live queue, consultation, prescriptions, billing and reports.
One Next.js program serves the screens and the server work. A small worker handles background jobs.

[About the product](../README.md) · [Going live](DEPLOY.md) · [Backups](BACKUP.md) · [QA](QA-GUIDE.md) · [Screens](ui-guide.md)

## Stack

| Part     | Choice                                                           |
| -------- | ---------------------------------------------------------------- |
| App      | Next.js 16 (App Router), React 19, TypeScript (strict)           |
| Database | PostgreSQL 17, Kysely, plain SQL migrations                      |
| Screens  | Tailwind CSS 4, FlyonUI (CSS only), Lucide, IBM Plex Sans        |
| Rules    | Zod for input, argon2id for passwords, TOTP for two-step sign in |
| Tests    | Vitest, Playwright with axe, Biome                               |
| Running  | Docker, Caddy (HTTPS)                                            |

## Run it

Needs Node 24 and Docker.

```sh
npm ci
npm run setup          # makes .env with random local secrets
npm run db:up          # PostgreSQL on port 5440
npm run db:migrate
npm run admin:create   # your platform admin
npm run seed           # optional: a busy made-up clinic with 3 months of history
npm run dev            # http://localhost:3000, and the worker
```

Clinic sign in is at `/sign-in`, platform sign in at `/admin/sign-in`.

## How it fits together

```mermaid
flowchart LR
  B[Browser] --> W[Next.js app]
  P[Patient link] --> W
  W -->|rows only| D[(PostgreSQL)]
  K[Worker] --> D
  K --> S[SMS company]
  K --> F[Encrypted backups]
  W -. optional .-> M[Email]
```

| Folder                     | What is in it                                            |
| -------------------------- | -------------------------------------------------------- |
| `src/app`                  | Pages, server actions and routes                         |
| `src/components`           | Screens and shared controls                              |
| `src/server`               | Business rules and database work, by area                |
| `src/lib`                  | Validation, money, time and labels, shared by both sides |
| `db/platform`, `db/clinic` | Migrations for the platform and for each clinic          |
| `scripts`                  | Setup, migrations, worker, backups, demo data            |
| `deploy`                   | Production compose file, Caddy and setup                 |
| `tests`                    | Unit, integration and browser tests                      |

## Data

- `platform` holds accounts, clinics, sign-ins, SMS jobs, backups and the history.
- Each clinic has its own schema, `clinic_<name>_<number>`, with its own patients and money.
- `clinic_owner` migrates and backs up. `clinic_app` runs the app and can only read and write rows.
- Changes to the database are new numbered files in `db/`. Never edit one that has run.

## Who can do what

| Role         | Main work                                                          |
| ------------ | ------------------------------------------------------------------ |
| Admin        | Approve clinics, SMS, lists, backups. Two-step sign in is required |
| Manager      | Everything in one clinic except writing medical notes              |
| Doctor       | Own patients and own queue. Signs only after papers are checked    |
| Receptionist | Patients, bookings, queue. Sees allergies and visit dates only     |
| Cashier      | Bills, payments, money reports, signed prescriptions               |

The full table is in the [QA guide](QA-GUIDE.md#who-may-do-what).

## Rules of the code

1. Clinic pages and actions start with `requireClinic(...)`, admin ones with `requireAdmin()`. A test checks this.
2. The schema name always comes from the signed-in session, through `clinicDb(user.schema)`.
3. Input is checked with Zod on the server. Problems people can fix are `UserError`.
4. Money is whole cents (`src/lib/money.ts`). Anything that can be pressed twice carries a key.
5. Signed notes and issued bills never change; database triggers enforce it. Corrections are new records.
6. History is written in the same transaction as the change.
7. SMS is written to an outbox with the change, and sent only by the worker.
8. Times are Sri Lanka time (`src/lib/time.ts`). Private pages are never cached.
9. Product and company names live only in `src/config/brand.ts`.

## Guide and Pip's tour

- The manual's words are in `src/lib/guide/manual.ts`, the tour's in `src/lib/guide/tours.ts`. Each job sees only its own articles and sections.
- The tour points at screens through `data-tour="name"` marks (shared controls take a `tour` prop). Renaming or removing a mark breaks a step, and `tests/unit/guide.test.ts` fails.
- A step only looks and explains: it may open a page or follow a link, but never presses a button or changes data.
- Progress (welcome answered, sections finished) is kept per person and per job in `platform.guide_progress` (`db/platform/007_guide.sql`). The running tour lives in the tab's `sessionStorage` (`kq-tour`).
- The tour's code loads only when someone starts it.

## Security

Schema per clinic, two database roles, argon2id, TOTP with recovery codes, rate limits, hashed tokens, sealed secrets, strict headers, encrypted backups, and a history that the app cannot edit. A live site refuses to start with unsafe settings.

## Settings

| Name                                 | Use                                             |
| ------------------------------------ | ----------------------------------------------- |
| `DATABASE_URL`, `OWNER_DATABASE_URL` | The limited and the owner connection            |
| `SECRET_KEY`                         | Seals two-step and SMS secrets                  |
| `BACKUP_KEY`                         | Locks backups. Without it they cannot be opened |
| `BACKUP_DIR`, `BACKUP_KEEP_DAYS`     | Where backups go, and for how long              |
| `APP_URL`, `TRUST_PROXY`             | Public address; `1` behind Caddy                |
| `SMTP_URL`, `MAIL_FROM`              | Email (optional)                                |

SMS is set up in Admin, SMS. Practice mode makes messages without sending them.

## Commands

| Command                                         | Does                                            |
| ----------------------------------------------- | ----------------------------------------------- |
| `npm run typecheck`, `npm run lint`, `npm test` | Quick checks                                    |
| `npm run test:integration`                      | Real database tests, on the `_test` database    |
| `npm run build && npm run test:e2e`             | Browser tests on phone, tablet and desktop      |
| `npm run check:brand`                           | Looks for retired names                         |
| `npm run backup`                                | Backup now; `-- drill` proves it restores       |
| `npm run admin:reset`                           | Lets a locked-out admin back in                 |
| `npm run seed`                                  | Busy sample clinics; `-- --fresh` replaces them |
| `npm run pack:qa`                               | Zip files for QA in `release/`                  |

To check speed on a large clinic: `SEED_TAG=big SEED_DAYS=1095 SEED_PATIENTS=20000 npm run seed`, then `npx tsx --conditions=react-server --env-file=.env scripts/measure.ts big`. It prints how long each main screen's queries take. On 20,000 patients and 22,000 bills, every screen takes under 60 ms.

## Not done yet

Sinhala and Tamil, live SMS with a real account, a lawyer-approved privacy notice and terms (drafts in `src/app/privacy` and `src/app/terms`, details in `src/config/legal.ts`), and review by a clinician, an accountant and a lawyer. See the checklist in [Going live](DEPLOY.md).
