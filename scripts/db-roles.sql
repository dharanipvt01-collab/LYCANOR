-- Run once as PostgreSQL superuser / migration admin to provision the least-privilege runtime role.
-- Replace 'CHANGE_ME_STRONG_PASSWORD' before executing in staging or production.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lycanor_app') THEN
    CREATE ROLE lycanor_app LOGIN PASSWORD 'CHANGE_ME_STRONG_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO lycanor_app;

-- Grant data manipulation only (no DDL, no TRUNCATE) on existing and future tables
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lycanor_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lycanor_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lycanor_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO lycanor_app;
