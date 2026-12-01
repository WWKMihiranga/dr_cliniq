# Nirostiq

Clinic and dispensary platform by Kallistiq (Pvt) Ltd. Next.js, TypeScript, PostgreSQL.

## First time

Needs Node 24 and Docker Desktop (running).

    nvm use
    npm ci
    npm run setup          # creates .env with random local secrets
    npm run db:up          # separate PostgreSQL 17 on port 5440
    npm run db:migrate
    npm run admin:create   # your platform admin

## Every day

    npm run db:up
    npm run db:migrate     # after pulling new work
    npm run dev            # website on http://localhost:3000, and the worker

The worker sends SMS and closes forgotten sessions. In production run both
`npm start` and `npm run worker`; more than one worker is safe.

Platform sign in: /admin/sign-in. Clinic sign in: /sign-in.

## Checks

    npm run typecheck && npm run lint && npm test
    npm run test:integration          # uses the _test database only
    npm run build && npm run test:e2e # needs Google Chrome
    npm run check:brand

## Rules

- `src/config/brand.ts` is the only place for product and company names.
- Every clinic page and action starts with `requireClinic(...)`; every admin one with `requireAdmin()`.
- Clinic data lives in its own schema. Use `quoteClinicSchema` and never build a schema name by hand.
- Only `provision` may use the owner database connection.
- SMS is written to the outbox inside the change it announces (`announce`), and sent only by the worker.
- Private pages are never cached. Heavy libraries (Three.js, Lottie) load only on demand.
- Money is whole cents (`src/lib/money.ts`). Never use ordinary numbers for amounts.
- An issued bill never changes. Money goes back as a refund, and a bill gets smaller with a credit note.
  The database enforces this too (`db/clinic/013_billing_safety.sql`).
- Reports are built in `src/server/billing/reports.ts`, which checks the role. Files are made on the server and every download is recorded.
