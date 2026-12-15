-- Row-Level Security (docs/14-access-rules.md, section 3). With no context set, nothing is visible.

CREATE FUNCTION "app_scope"() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.scope', true), '') $$;
CREATE FUNCTION "app_org_id"() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.current_org_id', true), '')::uuid $$;

-- organisations
ALTER TABLE "organisations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organisations" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "organisations" TO actovara_app;
CREATE POLICY "organisations_select_0" ON "organisations" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND id = app_org_id()) OR (app_scope() = 'platform'));
CREATE POLICY "organisations_insert_1" ON "organisations" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'platform');
CREATE POLICY "organisations_update_2" ON "organisations" FOR UPDATE TO actovara_app USING ((app_scope() = 'tenant' AND id = app_org_id()) OR (app_scope() = 'platform')) WITH CHECK ((app_scope() = 'tenant' AND id = app_org_id()) OR (app_scope() = 'platform'));

-- users
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "users" TO actovara_app;
CREATE POLICY "users_select_0" ON "users" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));
CREATE POLICY "users_insert_1" ON "users" FOR INSERT TO actovara_app WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));
CREATE POLICY "users_update_2" ON "users" FOR UPDATE TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform')) WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));

-- sessions
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sessions" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "sessions" TO actovara_app;
CREATE POLICY "sessions_select_0" ON "sessions" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));
CREATE POLICY "sessions_insert_1" ON "sessions" FOR INSERT TO actovara_app WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));
CREATE POLICY "sessions_update_2" ON "sessions" FOR UPDATE TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform')) WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));

-- invite_tokens
ALTER TABLE "invite_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invite_tokens" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "invite_tokens" TO actovara_app;
CREATE POLICY "invite_tokens_select_0" ON "invite_tokens" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));
CREATE POLICY "invite_tokens_insert_1" ON "invite_tokens" FOR INSERT TO actovara_app WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));
CREATE POLICY "invite_tokens_update_2" ON "invite_tokens" FOR UPDATE TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform')) WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));

-- password_reset_tokens
ALTER TABLE "password_reset_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "password_reset_tokens" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "password_reset_tokens" TO actovara_app;
CREATE POLICY "password_reset_tokens_select_0" ON "password_reset_tokens" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND org_id IS NULL));
CREATE POLICY "password_reset_tokens_insert_1" ON "password_reset_tokens" FOR INSERT TO actovara_app WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND org_id IS NULL));
CREATE POLICY "password_reset_tokens_update_2" ON "password_reset_tokens" FOR UPDATE TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND org_id IS NULL)) WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND org_id IS NULL));

-- login_throttles
ALTER TABLE "login_throttles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "login_throttles" FORCE ROW LEVEL SECURITY;

-- org_counters
ALTER TABLE "org_counters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "org_counters" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "org_counters" TO actovara_app;
CREATE POLICY "org_counters_select_0" ON "org_counters" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "org_counters_insert_1" ON "org_counters" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "org_counters_update_2" ON "org_counters" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- stored_files
ALTER TABLE "stored_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stored_files" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "stored_files" TO actovara_app;
CREATE POLICY "stored_files_select_0" ON "stored_files" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "stored_files_insert_1" ON "stored_files" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "stored_files_update_2" ON "stored_files" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- properties
ALTER TABLE "properties" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "properties" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "properties" TO actovara_app;
CREATE POLICY "properties_select_0" ON "properties" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "properties_insert_1" ON "properties" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "properties_update_2" ON "properties" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- property_requirements
ALTER TABLE "property_requirements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "property_requirements" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "property_requirements" TO actovara_app;
CREATE POLICY "property_requirements_select_0" ON "property_requirements" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "property_requirements_insert_1" ON "property_requirements" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "property_requirements_update_2" ON "property_requirements" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- certificates
ALTER TABLE "certificates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "certificates" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "certificates" TO actovara_app;
CREATE POLICY "certificates_select_0" ON "certificates" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "certificates_insert_1" ON "certificates" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "certificates_update_2" ON "certificates" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- actions
ALTER TABLE "actions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "actions" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "actions" TO actovara_app;
CREATE POLICY "actions_select_0" ON "actions" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "actions_insert_1" ON "actions" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "actions_update_2" ON "actions" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- action_attachments
ALTER TABLE "action_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "action_attachments" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "action_attachments" TO actovara_app;
CREATE POLICY "action_attachments_select_0" ON "action_attachments" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "action_attachments_insert_1" ON "action_attachments" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "action_attachments_update_2" ON "action_attachments" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- evidence
ALTER TABLE "evidence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "evidence" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "evidence" TO actovara_app;
CREATE POLICY "evidence_select_0" ON "evidence" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "evidence_insert_1" ON "evidence" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "evidence_update_2" ON "evidence" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- action_links
ALTER TABLE "action_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "action_links" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "action_links" TO actovara_app;
CREATE POLICY "action_links_select_0" ON "action_links" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "action_links_insert_1" ON "action_links" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "action_links_update_2" ON "action_links" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- share_links
ALTER TABLE "share_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "share_links" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "share_links" TO actovara_app;
CREATE POLICY "share_links_select_0" ON "share_links" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "share_links_insert_1" ON "share_links" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "share_links_update_2" ON "share_links" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- action_updates
ALTER TABLE "action_updates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "action_updates" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON "action_updates" TO actovara_app;
CREATE POLICY "action_updates_select_0" ON "action_updates" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "action_updates_insert_1" ON "action_updates" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- reports
ALTER TABLE "reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reports" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON "reports" TO actovara_app;
CREATE POLICY "reports_select_0" ON "reports" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "reports_insert_1" ON "reports" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- share_accesses
ALTER TABLE "share_accesses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "share_accesses" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON "share_accesses" TO actovara_app;
CREATE POLICY "share_accesses_select_0" ON "share_accesses" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "share_accesses_insert_1" ON "share_accesses" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- import_logs
ALTER TABLE "import_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_logs" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON "import_logs" TO actovara_app;
CREATE POLICY "import_logs_select_0" ON "import_logs" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "import_logs_insert_1" ON "import_logs" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());

-- import_drafts
ALTER TABLE "import_drafts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_drafts" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_drafts" TO actovara_app;
CREATE POLICY "import_drafts_select_0" ON "import_drafts" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "import_drafts_insert_1" ON "import_drafts" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "import_drafts_update_2" ON "import_drafts" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "import_drafts_delete_3" ON "import_drafts" FOR DELETE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());

-- compliance_types
ALTER TABLE "compliance_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "compliance_types" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "compliance_types" TO actovara_app;
CREATE POLICY "compliance_types_select_0" ON "compliance_types" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND app_org_id() IS NOT NULL AND (org_id IS NULL OR org_id = app_org_id())) OR (app_scope() = 'platform' AND org_id IS NULL));
CREATE POLICY "compliance_types_insert_1" ON "compliance_types" FOR INSERT TO actovara_app WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND org_id IS NULL));
CREATE POLICY "compliance_types_update_2" ON "compliance_types" FOR UPDATE TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND org_id IS NULL)) WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND org_id IS NULL));

-- legislation_refs
ALTER TABLE "legislation_refs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "legislation_refs" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON "legislation_refs" TO actovara_app;
CREATE POLICY "legislation_refs_select_0" ON "legislation_refs" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND app_org_id() IS NOT NULL AND (org_id IS NULL OR org_id = app_org_id())) OR (app_scope() = 'platform' AND org_id IS NULL));
CREATE POLICY "legislation_refs_insert_1" ON "legislation_refs" FOR INSERT TO actovara_app WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND org_id IS NULL));

-- notification_logs
ALTER TABLE "notification_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_logs" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "notification_logs" TO actovara_app;
CREATE POLICY "notification_logs_select_0" ON "notification_logs" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND (org_id IS NULL OR type = 'invite')));
CREATE POLICY "notification_logs_insert_1" ON "notification_logs" FOR INSERT TO actovara_app WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND (org_id IS NULL OR type = 'invite')));
CREATE POLICY "notification_logs_update_2" ON "notification_logs" FOR UPDATE TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND (org_id IS NULL OR type = 'invite'))) WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND (org_id IS NULL OR type = 'invite')));

-- audit_logs
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON "audit_logs" TO actovara_app;
CREATE POLICY "audit_logs_select_0" ON "audit_logs" FOR SELECT TO actovara_app USING ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform' AND entity_type IN ('organisation', 'user', 'session', 'compliance_type')));
CREATE POLICY "audit_logs_insert_1" ON "audit_logs" FOR INSERT TO actovara_app WITH CHECK ((app_scope() = 'tenant' AND org_id = app_org_id()) OR (app_scope() = 'platform'));
