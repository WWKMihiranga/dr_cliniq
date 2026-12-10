# Dr Cliniq: for developers

One Next.js program serves the screens and the server work. A small worker sends SMS and makes backups.

[About the product](README.md)

Version **1.0.0**, the first release as Dr Cliniq.

## Stack

| Part     | Choice                                                           |
| -------- | ---------------------------------------------------------------- |
| App      | Next.js 16 (App Router), React 19, TypeScript (strict)           |
| Database | PostgreSQL 17, Kysely, plain SQL migrations                      |
| Screens  | Tailwind CSS 4, FlyonUI (CSS only), Lucide, IBM Plex Sans        |
| Rules    | Zod for input, argon2id for passwords, TOTP for two-step sign in |
| Tests    | Vitest, Playwright with axe, Biome                               |
| Running  | Docker, Caddy (HTTPS)                                            |

This Next.js version differs from older ones. Read the guide in `node_modules/next/dist/docs/` before changing how pages, routes or caching work.

## Run it

Needs Node 24 and Docker.

```sh
npm ci
npm run setup          # makes .env with random local secrets
npm run db:up          # PostgreSQL on port 5440
npm run db:migrate
npm run admin:create   # your platform admin
npm run seed           # optional: busy made-up clinics with 3 months of history
npm run dev            # http://localhost:3000, and the worker
```

Clinic sign in is at `/sign-in`, platform sign in at `/admin/sign-in`.

## Where things are

| Folder                     | What is in it                                            |
| -------------------------- | -------------------------------------------------------- |
| `src/app`                  | Pages, server actions and routes                         |
| `src/components`           | Screens and shared controls                              |
| `src/server`               | Business rules and database work, by area                |
| `src/lib`                  | Validation, money, time and labels, shared by both sides |
| `src/lib/guide`            | The manual's words and Pip's tours, per job              |
| `db/platform`, `db/clinic` | Migrations for the platform and for each clinic          |
| `scripts`                  | Setup, migrations, worker, backups, sample data          |
| `deploy`                   | Production compose file, Caddy and setup                 |
| `tests`                    | Unit, integration and browser tests                      |

Each clinic has its own database schema. `clinic_owner` migrates and backs up; `clinic_app` runs the app and can only read and write rows.

## Rules of the code

1. Clinic pages and actions start with `requireClinic(...)`, admin ones with `requireAdmin()`. A test checks this.
2. The schema name always comes from the signed-in session, through `clinicDb(user.schema)`.
3. Input is checked with Zod on the server. Problems people can fix are `UserError`.
4. Money is whole cents (`src/lib/money.ts`). Anything that can be pressed twice carries a key.
5. Signed notes and issued bills never change; database triggers enforce it. Corrections are new records.
6. History is written in the same transaction as the change.
7. SMS goes into an outbox with the change and is sent only by the worker.
8. Times are Sri Lanka time (`src/lib/time.ts`). Private pages are never cached.
9. Product and company names live only in `src/config/brand.ts`.
10. Database changes are new numbered files in `db/`. Never edit one that has run.
11. Pip's tour points at screens through `data-tour="name"` marks. Renaming or removing one breaks a step, and `tests/unit/guide.test.ts` fails.
12. Form pages wrap their form in `FormLayout` (`src/components/ui/page.tsx`), which adds the help card beside it.
13. A wrong address inside a portal is caught by `[...missing]/page.tsx`, which checks sign-in first and then calls `notFound()`, so the portal's own `not-found.tsx` shows with the menu.
14. Scripts that must run before the first paint (the opening animation, the saved theme) render as `type="text/plain"` when React draws them in the browser, so React does not warn. They still run from the server's HTML.
15. The browser tests find screens by their words. Keep "Cannot scan it?", "Turn on", "Enter your code", "I have saved them" and the recovery-code list (`ul.num`) as they are, or update the tests in the same change.

## Commands

| Command                                         | Does                                         |
| ----------------------------------------------- | -------------------------------------------- |
| `npm run typecheck`, `npm run lint`, `npm test` | Quick checks                                 |
| `npm run test:integration`                      | Real database tests, on the `_test` database |
| `npm run build && npm run test:e2e`             | Browser tests on phone, tablet and desktop   |
| `npm run check:brand`                           | Looks for retired names                      |
| `npm run backup`                                | Backup now; `-- drill` proves it restores    |
| `npm run admin:reset`                           | Lets a locked-out admin back in              |
| `npm run seed`                                  | Sample clinics; `-- --fresh` replaces them   |

## What changed in 1.0.0

- **Name:** Nirostiq became Dr Cliniq, with a new logo (`src/app/icon.svg`, `apple-icon.tsx`). Server, database and backup names keep `nirostiq`, so nothing on the live server moves.
- **Opening animation:** rebuilt in CSS only. The early script is in `src/components/landing/splash-script.tsx`.
- **Pip and the manual:** `src/components/guide`, `src/lib/guide`, `src/server/guide.ts` and `src/app/guide-actions.ts`. Progress is kept per person and job in `platform.guide_progress` (`db/platform/007_guide.sql`).
- **Form pages:** the new `FormLayout`, with a help card taken from the manual.
- **Sign-in pages:** invitation, new password, two-step and admin sign-in now use the picture layout in `src/components/auth/frame.tsx`. Recovery codes can be copied or printed.
- **Not found:** in-portal pages in `src/app/clinic` and `src/app/admin/(portal)`, using `src/components/ui/lost.tsx`.
- **Admin:** page-by-page lists for clinic messages, SMS use and backups (`pageOf` and `Pager`).

## Updating the live site

Make a backup first (Admin, Backups, Back up now), then on the server:

```sh
git pull
docker compose --env-file .env.production -f deploy/compose.yml up -d --build
```

Database changes in `db/` run on their own before the new version starts. There is no separate migrate step.

## More

The full guides (going live, backups, QA and the screen rules) are kept by the team, outside this repository. Ask for a copy.
