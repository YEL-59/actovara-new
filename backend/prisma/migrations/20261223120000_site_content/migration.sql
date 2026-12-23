-- Website content managed by the platform admin: company details, footer, logo, sign-in panel and legal pages.
-- The data is public by design, so anyone may read it. Only the platform scope may change it.

ALTER TYPE "audit_entity" ADD VALUE IF NOT EXISTS 'site_content';

CREATE TABLE "site_settings" (
  "id" VARCHAR(20) NOT NULL DEFAULT 'site',
  "company_name" VARCHAR(200) NOT NULL DEFAULT '',
  "registered_address" VARCHAR(500) NOT NULL DEFAULT '',
  "support_email" VARCHAR(254) NOT NULL DEFAULT '',
  "phone" VARCHAR(40) NOT NULL DEFAULT '',
  "footer_text" VARCHAR(300) NOT NULL DEFAULT '',
  "logo_bytes" BYTEA,
  "logo_mime_type" VARCHAR(40),
  "auth_badge" VARCHAR(120) NOT NULL,
  "auth_headline" VARCHAR(200) NOT NULL,
  "auth_intro" VARCHAR(400) NOT NULL,
  "auth_highlights" TEXT[] NOT NULL,
  "auth_footer_line" VARCHAR(300) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_by_id" UUID,
  CONSTRAINT "site_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "legal_pages" (
  "slug" VARCHAR(40) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "body" TEXT NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_by_id" UUID,
  CONSTRAINT "legal_pages_pkey" PRIMARY KEY ("slug")
);

-- Defaults: the text the sign-in panel and legal pages showed before the CMS existed.
INSERT INTO "site_settings" ("id", "auth_badge", "auth_headline", "auth_intro", "auth_highlights", "auth_footer_line", "updated_at")
VALUES (
  'site',
  'UK Property Compliance Platform',
  'Stay ahead of every statutory duty across your portfolio.',
  'Centralise certificates, spot upcoming renewals early, and keep an audit-ready trail from inspection to sign-off.',
  ARRAY[
    'Live portfolio RAG status across gas, electrical, fire & EPC duties',
    'Versioned certificate register with automated 60 / 30 / 7-day reminders',
    'Full remediation action tracking with evidence & verification sign-off'
  ],
  'Audit-ready compliance tracking for landlords, letting agents & property managers.',
  now()
);

INSERT INTO "legal_pages" ("slug", "title", "body", "updated_at") VALUES
('privacy', 'Privacy notice', '[Company legal name] operates Actovara. This notice explains what personal data we collect when you use the service.

Data we collect: your name, work email address, role, and the property and compliance records you enter.

Why we use it: to run your account, send certificate and action reminders you have not turned off, and keep an audit record of changes.

Retention: [retention period to be confirmed].

Your rights: you can ask to see, correct or delete your data. Contact us at [support email].', now()),
('terms', 'Terms of use', 'These terms govern your use of Actovara, provided by [Company legal name].

Accounts: keep your sign-in details private. Your organisation''s administrator manages who has access.

Your content: you are responsible for the accuracy of the records you enter.

Liability and governing law: [to be confirmed by the client''s legal advisers].', now()),
('cookies', 'Cookie notice', 'Actovara uses cookies that are needed to keep you signed in and to keep the service secure.

Essential cookies: session and sign-in cookies. These cannot be turned off while you use the service.

Other cookies: [list any analytics or other cookies, to be confirmed].

Remember me: if you tick this on sign-in, your session is kept on this device.', now()),
('contact', 'Contact us', 'Company: [Company legal name]

Address: [Registered address]

Email: [support email]

Phone: [phone number]

For account access problems, sign in first and use the Support page. Do not send passwords by email.', now()),
('support', 'Support', 'Cannot sign in? Use the forgot password link. If that does not help, contact your organisation''s administrator.

Link not working? Ask the sender for a new link. Links expire or are withdrawn by the property manager.

Still stuck? Email [support email] with a short description. Do not include your password.', now());

-- Row-Level Security: read for everyone, write only in the platform scope.
ALTER TABLE "site_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "site_settings" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "site_settings" TO actovara_app;
CREATE POLICY "site_settings_select_0" ON "site_settings" FOR SELECT TO actovara_app USING (true);
CREATE POLICY "site_settings_insert_1" ON "site_settings" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'platform');
CREATE POLICY "site_settings_update_2" ON "site_settings" FOR UPDATE TO actovara_app USING (app_scope() = 'platform') WITH CHECK (app_scope() = 'platform');

ALTER TABLE "legal_pages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "legal_pages" FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "legal_pages" TO actovara_app;
CREATE POLICY "legal_pages_select_0" ON "legal_pages" FOR SELECT TO actovara_app USING (true);
CREATE POLICY "legal_pages_insert_1" ON "legal_pages" FOR INSERT TO actovara_app WITH CHECK (app_scope() = 'platform');
CREATE POLICY "legal_pages_update_2" ON "legal_pages" FOR UPDATE TO actovara_app USING (app_scope() = 'platform') WITH CHECK (app_scope() = 'platform');
