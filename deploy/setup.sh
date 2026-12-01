#!/bin/sh
# Writes .env.production with new random secrets. Never overwrites one.
set -e
cd "$(dirname "$0")/.."
[ -f .env.production ] && { echo ".env.production already exists; nothing changed."; exit 1; }
[ -n "$1" ] || { echo "Usage: sh deploy/setup.sh your-domain.lk"; exit 1; }
secret() { openssl rand -hex "$1"; }
owner=$(secret 24); app=$(secret 24)
umask 077
cat > .env.production <<END
# Keep a copy of this file somewhere safe outside the server. Backups cannot be opened without BACKUP_KEY,
# and two-step sign in and SMS settings cannot be read without SECRET_KEY.
SITE=$1
APP_URL=https://$1
TRUST_PROXY=1
SECRET_KEY=$(secret 32)
BACKUP_KEY=$(secret 32)
BACKUP_KEEP_DAYS=30
# Database on this server. For a managed database, leave COMPOSE_PROFILES empty and change the two addresses.
COMPOSE_PROFILES=own-database
DB_SUPERUSER_PASSWORD=$(secret 24)
DB_OWNER_PASSWORD=$owner
DB_APP_PASSWORD=$app
DATABASE_URL=postgresql://clinic_app:$app@db:5432/kallistiq_clinic
OWNER_DATABASE_URL=postgresql://clinic_owner:$owner@db:5432/kallistiq_clinic
# Email for password links (optional)
SMTP_URL=
MAIL_FROM=
END
echo "Made .env.production for https://$1"
