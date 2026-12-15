-- CreateEnum
CREATE TYPE "role" AS ENUM ('platform_admin', 'org_admin', 'manager');

-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('invited', 'active', 'deactivated');

-- CreateEnum
CREATE TYPE "org_status" AS ENUM ('active', 'suspended');

-- CreateEnum
CREATE TYPE "scan_status" AS ENUM ('pending', 'clean', 'infected', 'failed');

-- CreateEnum
CREATE TYPE "property_type" AS ENUM ('residential', 'hmo', 'commercial', 'mixed');

-- CreateEnum
CREATE TYPE "property_status" AS ENUM ('active', 'archived');

-- CreateEnum
CREATE TYPE "applicability" AS ENUM ('applicable', 'not_applicable');

-- CreateEnum
CREATE TYPE "action_source" AS ENUM ('manual', 'report_finding');

-- CreateEnum
CREATE TYPE "priority" AS ENUM ('low', 'medium', 'high', 'urgent');

-- CreateEnum
CREATE TYPE "action_status" AS ENUM ('open', 'in_progress', 'awaiting_verification', 'closed');

-- CreateEnum
CREATE TYPE "completion_method" AS ENUM ('evidence', 'confirmation');

-- CreateEnum
CREATE TYPE "action_update_type" AS ENUM ('created', 'note', 'status_change', 'evidence_added', 'verification_requested', 'more_evidence_requested', 'verified', 'reopened', 'due_date_changed', 'reassigned', 'attachment_added', 'sent_to_contact', 'external_link_revoked', 'external_comment');

-- CreateEnum
CREATE TYPE "evidence_status" AS ENUM ('submitted', 'accepted', 'rejected');

-- CreateEnum
CREATE TYPE "contact_role" AS ENUM ('contractor', 'facilities_manager', 'landlord', 'tenant', 'resident', 'other');

-- CreateEnum
CREATE TYPE "email_status" AS ENUM ('queued', 'sent', 'delivered', 'bounced', 'failed');

-- CreateEnum
CREATE TYPE "share_outcome" AS ENUM ('granted', 'bad_password', 'expired', 'revoked');

-- CreateEnum
CREATE TYPE "notification_type" AS ENUM ('cert_expiry', 'action_overdue', 'action_assigned', 'action_external', 'invite', 'password_reset');

-- CreateEnum
CREATE TYPE "import_type" AS ENUM ('properties', 'certificates');

-- CreateEnum
CREATE TYPE "import_status" AS ENUM ('completed', 'partial', 'failed');

-- CreateEnum
CREATE TYPE "actor_role" AS ENUM ('platform_admin', 'org_admin', 'manager', 'external', 'system');

-- CreateEnum
CREATE TYPE "audit_verb" AS ENUM ('create', 'update', 'delete', 'archive', 'login', 'logout', 'login_failed', 'export', 'share', 'revoke', 'download', 'verify', 'reopen', 'import');

-- CreateEnum
CREATE TYPE "audit_entity" AS ENUM ('property', 'certificate', 'action', 'report', 'share_link', 'user', 'organisation', 'compliance_type', 'session');

-- CreateTable
CREATE TABLE "organisations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "legal_name" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "address_line1" TEXT NOT NULL,
    "address_line2" TEXT,
    "city" TEXT NOT NULL,
    "postcode" TEXT NOT NULL,
    "reminder_thresholds" INTEGER[] DEFAULT ARRAY[90, 60, 30, 14, 7]::INTEGER[],
    "due_soon_days" INTEGER NOT NULL,
    "reminder_recipients" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "timezone" TEXT NOT NULL DEFAULT 'Europe/London',
    "seat_limit" INTEGER NOT NULL,
    "status" "org_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organisations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "org_id" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "role" NOT NULL,
    "status" "user_status" NOT NULL DEFAULT 'invited',
    "job_title" TEXT,
    "password_hash" TEXT,
    "notification_prefs" JSONB NOT NULL,
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "org_id" UUID,
    "token_hash" TEXT NOT NULL,
    "csrf_secret" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "user_agent" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invite_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "org_id" UUID,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invite_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "org_id" UUID,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_throttles" (
    "email_hash" TEXT NOT NULL,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "login_throttles_pkey" PRIMARY KEY ("email_hash")
);

-- CreateTable
CREATE TABLE "org_counters" (
    "org_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "org_counters_pkey" PRIMARY KEY ("org_id","name")
);

-- CreateTable
CREATE TABLE "stored_files" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "scan_status" "scan_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "properties" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address_line1" TEXT NOT NULL,
    "address_line2" TEXT,
    "city" TEXT NOT NULL,
    "postcode" TEXT NOT NULL,
    "type" "property_type" NOT NULL,
    "units" INTEGER,
    "floors" INTEGER,
    "manager_id" UUID,
    "contacts" JSONB NOT NULL DEFAULT '[]',
    "cover_file_id" UUID,
    "cover_preset" TEXT,
    "status" "property_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "properties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_types" (
    "id" UUID NOT NULL,
    "org_id" UUID,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "applicable_to" TEXT[],
    "default_renewal_months" INTEGER,
    "store_only" BOOLEAN NOT NULL DEFAULT false,
    "affects_rag" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "compliance_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legislation_refs" (
    "id" UUID NOT NULL,
    "compliance_type_id" UUID NOT NULL,
    "org_id" UUID,
    "version" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "effective_from" DATE NOT NULL,
    "edited_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legislation_refs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_requirements" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "compliance_type_id" UUID NOT NULL,
    "applicability" "applicability" NOT NULL DEFAULT 'applicable',
    "na_reason" TEXT,
    "renewal_months_override" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "property_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificates" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "requirement_id" UUID NOT NULL,
    "compliance_type_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "issue_date" DATE NOT NULL,
    "review_date" DATE,
    "expiry_date" DATE,
    "expiry_calculated" BOOLEAN NOT NULL DEFAULT false,
    "file_id" UUID,
    "notes" TEXT,
    "uploaded_by_id" UUID NOT NULL,
    "uploaded_by_name" TEXT NOT NULL,
    "superseded_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "actions" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "property_id" UUID NOT NULL,
    "requirement_id" UUID,
    "certificate_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "source" "action_source" NOT NULL,
    "source_ref" TEXT,
    "priority" "priority" NOT NULL,
    "owner_id" UUID NOT NULL,
    "due_date" DATE NOT NULL,
    "status" "action_status" NOT NULL DEFAULT 'open',
    "evidence_required" BOOLEAN NOT NULL DEFAULT false,
    "completion_method" "completion_method",
    "completion_note" TEXT,
    "completed_by_id" UUID,
    "completed_by_link_id" UUID,
    "completed_at" TIMESTAMPTZ(3),
    "external_contact" TEXT,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "closure_summary" TEXT,
    "reopen_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_updates" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "action_id" UUID NOT NULL,
    "author_user_id" UUID,
    "author_link_id" UUID,
    "author_name" TEXT NOT NULL,
    "type" "action_update_type" NOT NULL,
    "body" TEXT,
    "completion_method" "completion_method",
    "external" BOOLEAN NOT NULL DEFAULT false,
    "from_status" "action_status",
    "to_status" "action_status",
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_attachments" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "action_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "description" TEXT,
    "uploaded_by_id" UUID NOT NULL,
    "uploaded_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "action_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "status" "evidence_status" NOT NULL DEFAULT 'submitted',
    "uploaded_by_id" UUID,
    "uploaded_by_link_id" UUID,
    "uploaded_by_name" TEXT NOT NULL,
    "external" BOOLEAN NOT NULL DEFAULT false,
    "reviewed_by_id" UUID,
    "reviewed_by_name" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_links" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "action_id" UUID NOT NULL,
    "contact_name" TEXT NOT NULL,
    "contact_email" TEXT NOT NULL,
    "contact_role" "contact_role" NOT NULL,
    "contact_company" TEXT,
    "message" TEXT,
    "allow_evidence" BOOLEAN NOT NULL DEFAULT false,
    "token_hash" TEXT NOT NULL,
    "token_hint" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "email_status" "email_status" NOT NULL DEFAULT 'queued',
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_by_id" UUID,
    "revoked_by_name" TEXT,
    "access_count" INTEGER NOT NULL DEFAULT 0,
    "last_accessed_at" TIMESTAMPTZ(3),

    CONSTRAINT "action_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "generated_by_id" UUID NOT NULL,
    "generated_by_name" TEXT NOT NULL,
    "generated_at" TIMESTAMPTZ(3) NOT NULL,
    "file_id" UUID NOT NULL,
    "snapshot" JSONB NOT NULL,
    "snapshot_data" JSONB NOT NULL,
    "disclaimer_version" TEXT NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "share_links" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "token_hint" TEXT NOT NULL,
    "password_hash" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_by_id" UUID,
    "revoked_by_name" TEXT,
    "access_count" INTEGER NOT NULL DEFAULT 0,
    "last_accessed_at" TIMESTAMPTZ(3),

    CONSTRAINT "share_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "share_accesses" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "share_link_id" UUID NOT NULL,
    "accessed_at" TIMESTAMPTZ(3) NOT NULL,
    "ip" TEXT NOT NULL,
    "user_agent" TEXT NOT NULL,
    "outcome" "share_outcome" NOT NULL,

    CONSTRAINT "share_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_logs" (
    "id" UUID NOT NULL,
    "org_id" UUID,
    "user_id" UUID,
    "recipient_email" TEXT NOT NULL,
    "type" "notification_type" NOT NULL,
    "subject" TEXT NOT NULL,
    "entity_type" TEXT,
    "entity_id" UUID,
    "threshold" INTEGER,
    "dedupe_key" TEXT,
    "status" "email_status" NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "provider_message_id" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_drafts" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "import_type" "import_type" NOT NULL,
    "file_name" TEXT NOT NULL,
    "date_format" TEXT NOT NULL,
    "csv_text" TEXT NOT NULL,
    "mapping" JSONB NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "import_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_logs" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "import_type" "import_type" NOT NULL,
    "file_name" TEXT NOT NULL,
    "date_format" TEXT NOT NULL,
    "total_rows" INTEGER NOT NULL,
    "imported_count" INTEGER NOT NULL,
    "skipped_count" INTEGER NOT NULL,
    "error_count" INTEGER NOT NULL,
    "errors" JSONB NOT NULL DEFAULT '[]',
    "status" "import_status" NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "org_id" UUID,
    "actor_id" UUID,
    "actor_name" TEXT NOT NULL,
    "actor_role" "actor_role" NOT NULL,
    "action" "audit_verb" NOT NULL,
    "entity_type" "audit_entity" NOT NULL,
    "entity_id" UUID,
    "summary" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "organisations_status_idx" ON "organisations"("status");

-- CreateIndex
CREATE INDEX "users_org_id_status_idx" ON "users"("org_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "users_org_id_id_key" ON "users"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "invite_tokens_token_hash_key" ON "invite_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "invite_tokens_user_id_idx" ON "invite_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "stored_files_storage_key_key" ON "stored_files"("storage_key");

-- CreateIndex
CREATE INDEX "stored_files_org_id_scan_status_idx" ON "stored_files"("org_id", "scan_status");

-- CreateIndex
CREATE UNIQUE INDEX "stored_files_org_id_id_key" ON "stored_files"("org_id", "id");

-- CreateIndex
CREATE INDEX "properties_org_id_status_idx" ON "properties"("org_id", "status");

-- CreateIndex
CREATE INDEX "properties_org_id_manager_id_idx" ON "properties"("org_id", "manager_id");

-- CreateIndex
CREATE UNIQUE INDEX "properties_org_id_id_key" ON "properties"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "compliance_types_org_id_code_key" ON "compliance_types"("org_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "legislation_refs_compliance_type_id_version_key" ON "legislation_refs"("compliance_type_id", "version");

-- CreateIndex
CREATE INDEX "property_requirements_compliance_type_id_idx" ON "property_requirements"("compliance_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "property_requirements_property_id_compliance_type_id_key" ON "property_requirements"("property_id", "compliance_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "property_requirements_org_id_id_key" ON "property_requirements"("org_id", "id");

-- CreateIndex
CREATE INDEX "certificates_org_id_property_id_idx" ON "certificates"("org_id", "property_id");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_requirement_id_version_key" ON "certificates"("requirement_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_org_id_id_key" ON "certificates"("org_id", "id");

-- CreateIndex
CREATE INDEX "actions_org_id_status_due_date_idx" ON "actions"("org_id", "status", "due_date");

-- CreateIndex
CREATE INDEX "actions_org_id_property_id_idx" ON "actions"("org_id", "property_id");

-- CreateIndex
CREATE INDEX "actions_org_id_owner_id_idx" ON "actions"("org_id", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "actions_org_id_reference_key" ON "actions"("org_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "actions_org_id_id_key" ON "actions"("org_id", "id");

-- CreateIndex
CREATE INDEX "action_updates_action_id_created_at_idx" ON "action_updates"("action_id", "created_at");

-- CreateIndex
CREATE INDEX "action_attachments_action_id_idx" ON "action_attachments"("action_id");

-- CreateIndex
CREATE INDEX "evidence_action_id_status_idx" ON "evidence"("action_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "action_links_token_hash_key" ON "action_links"("token_hash");

-- CreateIndex
CREATE INDEX "action_links_action_id_idx" ON "action_links"("action_id");

-- CreateIndex
CREATE INDEX "reports_org_id_property_id_generated_at_idx" ON "reports"("org_id", "property_id", "generated_at");

-- CreateIndex
CREATE UNIQUE INDEX "reports_org_id_reference_key" ON "reports"("org_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "share_links_token_hash_key" ON "share_links"("token_hash");

-- CreateIndex
CREATE INDEX "share_links_org_id_property_id_idx" ON "share_links"("org_id", "property_id");

-- CreateIndex
CREATE UNIQUE INDEX "share_links_org_id_id_key" ON "share_links"("org_id", "id");

-- CreateIndex
CREATE INDEX "share_accesses_share_link_id_accessed_at_idx" ON "share_accesses"("share_link_id", "accessed_at");

-- CreateIndex
CREATE UNIQUE INDEX "notification_logs_dedupe_key_key" ON "notification_logs"("dedupe_key");

-- CreateIndex
CREATE INDEX "notification_logs_org_id_created_at_idx" ON "notification_logs"("org_id", "created_at");

-- CreateIndex
CREATE INDEX "notification_logs_status_idx" ON "notification_logs"("status");

-- CreateIndex
CREATE INDEX "import_drafts_expires_at_idx" ON "import_drafts"("expires_at");

-- CreateIndex
CREATE INDEX "import_logs_org_id_created_at_idx" ON "import_logs"("org_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_org_id_created_at_idx" ON "audit_logs"("org_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_org_id_entity_type_entity_id_idx" ON "audit_logs"("org_id", "entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invite_tokens" ADD CONSTRAINT "invite_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_counters" ADD CONSTRAINT "org_counters_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "properties" ADD CONSTRAINT "properties_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "properties" ADD CONSTRAINT "properties_org_id_manager_id_fkey" FOREIGN KEY ("org_id", "manager_id") REFERENCES "users"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "properties" ADD CONSTRAINT "properties_org_id_cover_file_id_fkey" FOREIGN KEY ("org_id", "cover_file_id") REFERENCES "stored_files"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_types" ADD CONSTRAINT "compliance_types_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legislation_refs" ADD CONSTRAINT "legislation_refs_compliance_type_id_fkey" FOREIGN KEY ("compliance_type_id") REFERENCES "compliance_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_requirements" ADD CONSTRAINT "property_requirements_org_id_property_id_fkey" FOREIGN KEY ("org_id", "property_id") REFERENCES "properties"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_requirements" ADD CONSTRAINT "property_requirements_compliance_type_id_fkey" FOREIGN KEY ("compliance_type_id") REFERENCES "compliance_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_org_id_property_id_fkey" FOREIGN KEY ("org_id", "property_id") REFERENCES "properties"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_org_id_requirement_id_fkey" FOREIGN KEY ("org_id", "requirement_id") REFERENCES "property_requirements"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_compliance_type_id_fkey" FOREIGN KEY ("compliance_type_id") REFERENCES "compliance_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_org_id_file_id_fkey" FOREIGN KEY ("org_id", "file_id") REFERENCES "stored_files"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actions" ADD CONSTRAINT "actions_org_id_property_id_fkey" FOREIGN KEY ("org_id", "property_id") REFERENCES "properties"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actions" ADD CONSTRAINT "actions_org_id_requirement_id_fkey" FOREIGN KEY ("org_id", "requirement_id") REFERENCES "property_requirements"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actions" ADD CONSTRAINT "actions_org_id_certificate_id_fkey" FOREIGN KEY ("org_id", "certificate_id") REFERENCES "certificates"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actions" ADD CONSTRAINT "actions_org_id_owner_id_fkey" FOREIGN KEY ("org_id", "owner_id") REFERENCES "users"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_updates" ADD CONSTRAINT "action_updates_org_id_action_id_fkey" FOREIGN KEY ("org_id", "action_id") REFERENCES "actions"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_attachments" ADD CONSTRAINT "action_attachments_org_id_action_id_fkey" FOREIGN KEY ("org_id", "action_id") REFERENCES "actions"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_attachments" ADD CONSTRAINT "action_attachments_org_id_file_id_fkey" FOREIGN KEY ("org_id", "file_id") REFERENCES "stored_files"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_org_id_action_id_fkey" FOREIGN KEY ("org_id", "action_id") REFERENCES "actions"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_org_id_file_id_fkey" FOREIGN KEY ("org_id", "file_id") REFERENCES "stored_files"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_links" ADD CONSTRAINT "action_links_org_id_action_id_fkey" FOREIGN KEY ("org_id", "action_id") REFERENCES "actions"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_org_id_property_id_fkey" FOREIGN KEY ("org_id", "property_id") REFERENCES "properties"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_org_id_file_id_fkey" FOREIGN KEY ("org_id", "file_id") REFERENCES "stored_files"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_org_id_property_id_fkey" FOREIGN KEY ("org_id", "property_id") REFERENCES "properties"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "share_accesses" ADD CONSTRAINT "share_accesses_org_id_share_link_id_fkey" FOREIGN KEY ("org_id", "share_link_id") REFERENCES "share_links"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_drafts" ADD CONSTRAINT "import_drafts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_logs" ADD CONSTRAINT "import_logs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand written: rules Prisma cannot express (docs/07-database-design.md).
-- Row-Level Security is added in task 2.3, append-only protection in task 2.4.
-- ---------------------------------------------------------------------------

-- Unique indexes on expressions and subsets
CREATE UNIQUE INDEX "users_email_lower_key" ON "users" (lower("email"));
CREATE UNIQUE INDEX "properties_org_reference_lower_key" ON "properties" ("org_id", lower("reference"));
CREATE UNIQUE INDEX "compliance_types_global_code_key" ON "compliance_types" (lower("code")) WHERE "org_id" IS NULL;
CREATE UNIQUE INDEX "certificates_current_per_requirement_key" ON "certificates" ("requirement_id") WHERE "is_current";
CREATE INDEX "certificates_current_expiry_idx" ON "certificates" ("org_id", "expiry_date") WHERE "is_current";

-- Value rules
ALTER TABLE "organisations"
  ADD CONSTRAINT "organisations_due_soon_days_check" CHECK ("due_soon_days" BETWEEN 1 AND 365),
  ADD CONSTRAINT "organisations_seat_limit_check" CHECK ("seat_limit" BETWEEN 1 AND 500);
ALTER TABLE "users"
  ADD CONSTRAINT "users_org_by_role_check" CHECK (("role" = 'platform_admin') = ("org_id" IS NULL));
ALTER TABLE "properties"
  ADD CONSTRAINT "properties_units_check" CHECK ("units" >= 0),
  ADD CONSTRAINT "properties_floors_check" CHECK ("floors" >= 0);
ALTER TABLE "stored_files"
  ADD CONSTRAINT "stored_files_size_check" CHECK ("size_bytes" >= 0);
ALTER TABLE "compliance_types"
  ADD CONSTRAINT "compliance_types_renewal_check" CHECK ("default_renewal_months" BETWEEN 1 AND 120);
ALTER TABLE "property_requirements"
  ADD CONSTRAINT "property_requirements_na_reason_check"
    CHECK ("applicability" <> 'not_applicable' OR length(btrim(coalesce("na_reason", ''))) > 0),
  ADD CONSTRAINT "property_requirements_override_check" CHECK ("renewal_months_override" BETWEEN 1 AND 240);
ALTER TABLE "actions"
  ADD CONSTRAINT "actions_closed_verified_check"
    CHECK ("status" <> 'closed' OR ("verified_by_id" IS NOT NULL AND "verified_at" IS NOT NULL));
ALTER TABLE "action_updates"
  ADD CONSTRAINT "action_updates_one_author_check" CHECK (num_nonnulls("author_user_id", "author_link_id") = 1);

-- An organisation document type cannot reuse a global code
CREATE FUNCTION "check_compliance_code"() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW."org_id" IS NOT NULL AND EXISTS (
    SELECT 1 FROM "compliance_types" WHERE "org_id" IS NULL AND lower("code") = lower(NEW."code")
  ) THEN
    RAISE EXCEPTION 'document type code duplicates a global code' USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "compliance_types_code_guard" BEFORE INSERT OR UPDATE OF "code", "org_id" ON "compliance_types"
  FOR EACH ROW EXECUTE FUNCTION "check_compliance_code"();

-- A requirement or certificate may only use a global type or its own organisation's type
CREATE FUNCTION "check_compliance_type_owner"() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "compliance_types"
    WHERE "id" = NEW."compliance_type_id" AND ("org_id" IS NULL OR "org_id" = NEW."org_id")
  ) THEN
    RAISE EXCEPTION 'document type belongs to another organisation' USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "property_requirements_type_guard" BEFORE INSERT OR UPDATE OF "compliance_type_id", "org_id" ON "property_requirements"
  FOR EACH ROW EXECUTE FUNCTION "check_compliance_type_owner"();
CREATE TRIGGER "certificates_type_guard" BEFORE INSERT OR UPDATE OF "compliance_type_id", "org_id" ON "certificates"
  FOR EACH ROW EXECUTE FUNCTION "check_compliance_type_owner"();

-- Legislation text carries the same organisation as its document type
CREATE FUNCTION "check_legislation_org"() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "compliance_types"
    WHERE "id" = NEW."compliance_type_id" AND "org_id" IS NOT DISTINCT FROM NEW."org_id"
  ) THEN
    RAISE EXCEPTION 'organisation does not match the document type' USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "legislation_refs_org_guard" BEFORE INSERT OR UPDATE ON "legislation_refs"
  FOR EACH ROW EXECUTE FUNCTION "check_legislation_org"();

-- Sessions and tokens carry the same organisation as their user (their RLS depends on it)
CREATE FUNCTION "check_user_org"() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "users" WHERE "id" = NEW."user_id" AND "org_id" IS NOT DISTINCT FROM NEW."org_id"
  ) THEN
    RAISE EXCEPTION 'organisation does not match the user' USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "sessions_org_guard" BEFORE INSERT OR UPDATE OF "user_id", "org_id" ON "sessions"
  FOR EACH ROW EXECUTE FUNCTION "check_user_org"();
CREATE TRIGGER "invite_tokens_org_guard" BEFORE INSERT OR UPDATE OF "user_id", "org_id" ON "invite_tokens"
  FOR EACH ROW EXECUTE FUNCTION "check_user_org"();
CREATE TRIGGER "password_reset_tokens_org_guard" BEFORE INSERT OR UPDATE OF "user_id", "org_id" ON "password_reset_tokens"
  FOR EACH ROW EXECUTE FUNCTION "check_user_org"();
