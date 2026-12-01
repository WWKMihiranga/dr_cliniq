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
    npm run dev            # http://localhost:3000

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
- Private pages are never cached. Heavy libraries (Three.js, Lottie) load only on demand.
