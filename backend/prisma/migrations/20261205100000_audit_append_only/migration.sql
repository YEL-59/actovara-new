-- Append-only tables (docs/07, rule A). The application has no UPDATE, DELETE or TRUNCATE grant;
-- these triggers also stop the table owner.

CREATE FUNCTION "reject_change"() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END $$;

CREATE TRIGGER "audit_logs_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"();
CREATE TRIGGER "action_updates_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "action_updates"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"();
CREATE TRIGGER "reports_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "reports"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"();
CREATE TRIGGER "share_accesses_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "share_accesses"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"();
CREATE TRIGGER "legislation_refs_append_only" BEFORE UPDATE OR DELETE OR TRUNCATE ON "legislation_refs"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"();

-- The time of an audit record is always the database's, so it cannot be back-dated.
CREATE FUNCTION "stamp_audit_time"() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW."created_at" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "audit_logs_stamp_time" BEFORE INSERT ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION "stamp_audit_time"();
