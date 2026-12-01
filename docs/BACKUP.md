# Backups

A backup is one locked file with everything: accounts, every clinic, patients, notes, bills and history.
It is taken while people work, all from the same moment, and is read back in full before it is called good.

## Make one

| How                                | Where                                                        |
| ---------------------------------- | ------------------------------------------------------------ |
| By hand, any time                  | Admin, **Backups**, **Back up now**                          |
| Every night after 2 am (Sri Lanka) | Made by the worker. Kept 30 days (`BACKUP_KEEP_DAYS`)        |
| From the server                    | `npm run backup`                                             |
| One clinic's own copy, for reading | Manager: **Settings**, **Your data** (a zip of spreadsheets) |

Manual backups stay until someone deletes them. The newest five are never removed by themselves.
The spreadsheets are for reading and keeping; only the locked files can be put back.

## Keep them safe

1. Keep a copy of `.env.production` outside the server, for example in a password manager.
   **Without `BACKUP_KEY` no backup can ever be opened. Nobody can recover it.** `SECRET_KEY` is needed for two-step sign in and SMS settings.
2.  Copy backups off the server. Download from Admin, or copy the folder every night with a tool such as rclone:

        docker run --rm -v nirostiq-live_backups:/b:ro -v ~/.config/rclone:/config/rclone rclone/rclone copy /b remote:nirostiq-backups

3. Every month, practise. On a staging copy run `npm run backup -- drill`. It makes a backup, restores it into a throwaway database, compares every table and removes it.

## Put everything back

Always into a new, empty database. The old one is never touched, so nothing can be made worse.

1. Make a new database with the same two roles (`deploy/managed-database.sql`, with another database name).
2. `npm run backup -- check <file>`: says what is inside, or that it is damaged.
3. `npm run backup -- restore <file> postgresql://clinic_owner:...@host/new_database`
4. Change the two addresses in `.env.production` to the new database and restart.

Afterwards everyone signs in again. Waiting SMS are cancelled and live SMS is off, so nothing old is sent. Turn it on again in Admin, SMS.

## Put one clinic back

1. Admin: suspend the clinic. Make a backup first.
2. `npm run backup -- clinic <file> <schema>` (the schema is in `platform.tenants`).
3. Check it, then turn the clinic back on. Its data from before is kept under another name until you remove it.

Accounts, staff and the platform history stay as they are now; only the clinic's own records go back.

On the server, put `docker compose --env-file .env.production -f deploy/compose.yml exec worker npx tsx scripts/backup.ts` in place of `npm run backup --`.
