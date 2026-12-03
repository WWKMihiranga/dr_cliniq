-- Runs once, on an empty volume. Owner migrates and provisions; app can only read and write rows.
-- Plain SQL on purpose: a shell script stops working when a zip or Windows drops its permission to run.
\getenv owner_pw DB_OWNER_PASSWORD
\getenv app_pw DB_APP_PASSWORD
\getenv live LIVE_DATABASE_ONLY
CREATE ROLE clinic_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE clinic_app LOGIN PASSWORD :'app_pw';

CREATE DATABASE kallistiq_clinic OWNER clinic_owner;
\connect kallistiq_clinic
REVOKE ALL ON DATABASE kallistiq_clinic FROM PUBLIC;
GRANT CONNECT ON DATABASE kallistiq_clinic TO clinic_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO clinic_owner, clinic_app;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

\if :{?live}
\else
CREATE DATABASE kallistiq_clinic_test OWNER clinic_owner;
\connect kallistiq_clinic_test
REVOKE ALL ON DATABASE kallistiq_clinic_test FROM PUBLIC;
GRANT CONNECT ON DATABASE kallistiq_clinic_test TO clinic_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO clinic_owner, clinic_app;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
\endif
