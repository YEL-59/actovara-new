-- In-app notifications: each user sees their own rows (assignments, verifications to review).
-- The API filters by user; row-level security keeps every row inside its organisation.

CREATE TABLE "inbox_notifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "org_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "kind" VARCHAR(40) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "body" VARCHAR(500) NOT NULL DEFAULT '',
  "link" VARCHAR(300),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "read_at" TIMESTAMPTZ(3),
  CONSTRAINT "inbox_notifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "inbox_notifications_org_id_user_id_read_at_idx" ON "inbox_notifications" ("org_id", "user_id", "read_at");

ALTER TABLE "inbox_notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inbox_notifications" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "inbox_notifications" TO actovara_app;
CREATE POLICY "inbox_notifications_select_0" ON "inbox_notifications" FOR SELECT TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "inbox_notifications_insert_1" ON "inbox_notifications" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
CREATE POLICY "inbox_notifications_update_2" ON "inbox_notifications" FOR UPDATE TO actovara_app USING (app_scope() = 'tenant' AND org_id = app_org_id()) WITH CHECK (app_scope() = 'tenant' AND org_id = app_org_id());
