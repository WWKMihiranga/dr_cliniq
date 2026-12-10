# Going live

Two choices are still open: the server and the domain. Nothing in the code depends on either.

## Recommended

| What     | Choice                                                     | Why                                                              |
| -------- | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| Server   | One Linux server with 4 GB memory in Singapore or Mumbai   | Near Sri Lanka, enough for many clinics, easy to make larger     |
| Database | Managed PostgreSQL 17 in the same place, with daily copies | Survives a broken server; a second safety net beside our backups |
| Domain   | A `.com` or `.lk` the company owns, with the app on `app.` | The company site can then move without touching the system       |
| Email    | Any SMTP service; a free plan is enough to begin           | Password links and invites                                       |
| Copies   | Object storage with another company                        | One company's problem never reaches both                         |

To start cheaply, the database can run on the same server (the default here). Move to a managed one before real patients.

## First time

On the server, with Docker installed and the domain pointing at it:

    sh deploy/setup.sh app.your-domain.lk
    # Managed database: run deploy/managed-database.sql there, then in .env.production
    # empty COMPOSE_PROFILES and change DATABASE_URL and OWNER_DATABASE_URL (add ?sslmode=require)
    docker compose --env-file .env.production -f deploy/compose.yml up -d --build
    docker compose --env-file .env.production -f deploy/compose.yml exec worker npx tsx scripts/create-admin.ts

HTTPS is set up by itself. Open ports 80 and 443 only. Copy `.env.production` somewhere safe now (see BACKUP.md).

## Updating

    # Admin, Backups, Back up now
    git pull
    docker compose --env-file .env.production -f deploy/compose.yml up -d --build

Database changes run before the new version starts. To go back, check out the earlier version and restore the backup.

## Watching it

- `https://your-domain/api/health` answers `{"status":"ok"}` or 503. Point an uptime monitor at it.
- Admin shows a warning when the worker stops or there is no backup from the last day.
- `docker compose --env-file .env.production -f deploy/compose.yml logs -f web worker`

## Someone cannot get in

- Receptionists and cashiers: their manager, Staff, **Cannot sign in?**
- Doctors: Admin, the clinic, **Doctor cannot sign in?** Check who they are first. Managers cannot do this, so they cannot sign notes in a doctor's name.
- Manager: Admin, the clinic, **New password link**. Check who they are first.
- Platform admin: `docker compose ... exec worker npx tsx scripts/reset-admin.ts`

## Before the first real patient

- [ ] `.env.production` copied off the server, and one backup restored from that copy
- [ ] Off-server copies of backups running
- [ ] SMS account entered in Admin, SMS, Set up, and one test message received
- [ ] Email settings entered and one password link received
- [ ] Prices and clinic details set; one receipt and one prescription printed on the real printers
- [ ] A qualified clinician has reviewed the notes and prescription screens
- [ ] An accountant has reviewed bills, VAT and reports (VAT is off until then)
- [ ] A lawyer has reviewed privacy. The Personal Data Protection Act's main duties are reported to start on 1 January 2027; health data is sensitive data and this system may store it outside Sri Lanka. Privacy notice and terms are drafts until then
- [ ] `src/config/legal.ts` filled in (contact, country, helper companies) and `reviewed` set to true
- [ ] Written contracts with the hosting, SMS and email companies, and the patient notice (Settings, Patient notice) printed for each clinic's counter
- [ ] QA has signed off (QA-GUIDE.md)
