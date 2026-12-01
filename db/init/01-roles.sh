#!/bin/sh
# Runs once, on an empty volume. Owner migrates and provisions; app can only read and write rows.
set -e
psql -v ON_ERROR_STOP=1 -U postgres -v owner_pw="$DB_OWNER_PASSWORD" -v app_pw="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE clinic_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE clinic_app LOGIN PASSWORD :'app_pw';
CREATE DATABASE kallistiq_clinic OWNER clinic_owner;
CREATE DATABASE kallistiq_clinic_test OWNER clinic_owner;
SQL
for db in kallistiq_clinic kallistiq_clinic_test; do
  psql -v ON_ERROR_STOP=1 -U postgres -d "$db" <<SQL
REVOKE ALL ON DATABASE $db FROM PUBLIC;
GRANT CONNECT ON DATABASE $db TO clinic_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO clinic_owner, clinic_app;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
SQL
done
