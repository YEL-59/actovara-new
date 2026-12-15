-- Database roles (docs/14, section 2). Run once per database as an administrator, before migrations.
-- psql needs two variables, owner_password and app_password. Send them on stdin so they are not
-- visible in the process list:
--   \set owner_password '...'
--   \set app_password '...'
--   \i prisma/roles.sql
-- Safe to run again; it resets the two passwords.

\set ON_ERROR_STOP on

SELECT 'CREATE ROLE actovara_owner' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'actovara_owner') \gexec
SELECT 'CREATE ROLE actovara_app' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'actovara_app') \gexec

-- Owns the tables and runs migrations. The running application never uses it.
ALTER ROLE actovara_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'owner_password';
-- The application. Owns nothing and cannot bypass Row-Level Security.
ALTER ROLE actovara_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';

SELECT format('ALTER DATABASE %I OWNER TO actovara_owner', current_database()) \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO actovara_app', current_database()) \gexec

ALTER SCHEMA public OWNER TO actovara_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO actovara_app;

-- Hand over anything an administrator created earlier.
SELECT format('ALTER TABLE public.%I OWNER TO actovara_owner', tablename)
  FROM pg_tables WHERE schemaname = 'public' AND tableowner <> 'actovara_owner' \gexec
SELECT format('ALTER TYPE public.%I OWNER TO actovara_owner', t.typname)
  FROM pg_type t WHERE t.typnamespace = 'public'::regnamespace AND t.typtype = 'e' \gexec
SELECT format('ALTER FUNCTION %s OWNER TO actovara_owner', p.oid::regprocedure)
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace \gexec
