-- Contact form: messages from the public Contact page, and the topics the form offers (edited by the platform admin).
-- Anyone may send a message (the public form); only the platform scope may read or answer one.

ALTER TYPE "audit_entity" ADD VALUE IF NOT EXISTS 'contact_message';

CREATE TYPE "contact_status" AS ENUM ('open', 'closed');

CREATE TABLE "contact_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(100) NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "company" VARCHAR(150) NOT NULL DEFAULT '',
  "topic" VARCHAR(120) NOT NULL,
  "message" VARCHAR(2000) NOT NULL,
  "status" "contact_status" NOT NULL DEFAULT 'open',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "handled_at" TIMESTAMPTZ(3),
  "handled_by_id" UUID,
  CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "contact_messages_status_created_at_idx" ON "contact_messages" ("status", "created_at");

ALTER TABLE "site_settings" ADD COLUMN "contact_topics" TEXT[] NOT NULL DEFAULT ARRAY[
  'Cannot sign in or reset my password',
  'A share or action link does not work',
  'Question about my property records',
  'Billing or plan',
  'Something else'
];

-- Row-Level Security: a message can be sent by anyone (inserted in the platform scope by the API),
-- but only the platform scope can read, answer or change it.
ALTER TABLE "contact_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contact_messages" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "contact_messages" TO actovara_app;
CREATE POLICY "contact_messages_select_0" ON "contact_messages" FOR SELECT TO actovara_app USING (app_scope() = 'platform');
CREATE POLICY "contact_messages_insert_1" ON "contact_messages" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'platform');
CREATE POLICY "contact_messages_update_2" ON "contact_messages" FOR UPDATE TO actovara_app USING (app_scope() = 'platform') WITH CHECK (app_scope() = 'platform');
