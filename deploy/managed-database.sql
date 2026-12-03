-- Run once as the managed database's admin, on a new, empty database. Change both passwords first.
CREATE ROLE clinic_owner LOGIN PASSWORD 'change-me-owner';
CREATE ROLE clinic_app LOGIN PASSWORD 'change-me-app';
GRANT clinic_owner TO CURRENT_USER;
CREATE DATABASE kallistiq_clinic OWNER clinic_owner;
\connect kallistiq_clinic
REVOKE ALL ON DATABASE kallistiq_clinic FROM PUBLIC;
GRANT CONNECT ON DATABASE kallistiq_clinic TO clinic_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO clinic_owner, clinic_app;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
