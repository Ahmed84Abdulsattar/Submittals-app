-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateEnum
CREATE TYPE "LogType" AS ENUM ('SD', 'MS');

-- CreateEnum
CREATE TYPE "RevisionState" AS ENUM ('L', 'S', 'X');

-- CreateEnum
CREATE TYPE "RowSource" AS ENUM ('UNIFIED', 'LEGACY');

-- CreateEnum
CREATE TYPE "OverdueSource" AS ENUM ('EXCEL', 'CALCULATED');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('PENDING', 'ACTIVE');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "StatusGroup" AS ENUM ('APPROVED', 'UNDER_REVIEW', 'REJECTED', 'NOT_SUBMITTED', 'OTHER');

-- CreateEnum
CREATE TYPE "MappingKind" AS ENUM ('UNIFIED', 'LEGACY');

-- CreateEnum
CREATE TYPE "SourceFileStatus" AS ENUM ('PENDING', 'ACTIVE', 'REJECTED', 'SUPERSEDED', 'MISSING');

-- CreateEnum
CREATE TYPE "SourceFileOrigin" AS ENUM ('SHAREPOINT', 'UPLOAD', 'LEGACY_UPLOAD');

-- CreateEnum
CREATE TYPE "SyncTrigger" AS ENUM ('SCHEDULE', 'MANUAL', 'UPLOAD');

-- CreateEnum
CREATE TYPE "SyncRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS', 'NEEDS_CONFIRMATION', 'REJECTED', 'FAILED', 'DRY_RUN', 'DISCARDED');

-- CreateEnum
CREATE TYPE "HoldDecision" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CorrectionStatus" AS ENUM ('ACTIVE', 'CONFLICT', 'RESOLVED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "CorrectionResolution" AS ENUM ('AUTO_MATCHED', 'ACCEPT_EXCEL');

-- CreateEnum
CREATE TYPE "SnapshotTrigger" AS ENUM ('CLOSE', 'RECLOSE');

-- CreateEnum
CREATE TYPE "IssueType" AS ENUM ('CONCERN', 'IMPACT');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "password_hash" TEXT NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "password_changed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "ip" TEXT,
    "user_agent" TEXT,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "user_id" UUID,
    "succeeded" BOOLEAN NOT NULL,
    "reason" TEXT,
    "ip" TEXT,
    "attempted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reference_sets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "template_version_id" UUID NOT NULL,
    "project_id" UUID,
    "scope_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "reference_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disciplines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference_set_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disciplines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_groups" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference_set_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference_set_id" UUID NOT NULL,
    "seq_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group_id" UUID NOT NULL,
    "default_discipline_id" UUID,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference_set_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference_set_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "next_action" TEXT,
    "category" "StatusGroup" NOT NULL,
    "in_distribution" BOOLEAN NOT NULL DEFAULT true,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "status_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mapping_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "kind" "MappingKind" NOT NULL,
    "name" TEXT NOT NULL,
    "log_type" "LogType",
    "template_version_id" UUID,
    "project_code" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "definition" JSONB NOT NULL DEFAULT '{}',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "mapping_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "client" TEXT,
    "consultant" TEXT,
    "main_contractor" TEXT,
    "review_days_rev0" INTEGER NOT NULL DEFAULT 14,
    "review_days_resubmission" INTEGER NOT NULL DEFAULT 14,
    "status" "ProjectStatus" NOT NULL DEFAULT 'PENDING',
    "rejection_target" DECIMAL(5,4) NOT NULL DEFAULT 0.10,
    "template_version_id" UUID,
    "last_synced_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "approved_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "project_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_values" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "line" SMALLINT NOT NULL,
    "value" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "location_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID,
    "log_type" "LogType" NOT NULL,
    "source" "RowSource" NOT NULL DEFAULT 'UNIFIED',
    "origin" "SourceFileOrigin" NOT NULL,
    "sharepoint_item_id" TEXT,
    "e_tag" TEXT,
    "path" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "last_modified_at" TIMESTAMPTZ(3) NOT NULL,
    "size_bytes" BIGINT,
    "content_sha256" TEXT,
    "storage_key" TEXT,
    "template_version" TEXT,
    "profile_id" UUID,
    "status" "SourceFileStatus" NOT NULL DEFAULT 'PENDING',
    "last_sync_run_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "source_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "file_id" UUID NOT NULL,
    "project_id" UUID,
    "log_type" "LogType" NOT NULL,
    "source" "RowSource" NOT NULL DEFAULT 'UNIFIED',
    "trigger" "SyncTrigger" NOT NULL,
    "dry_run" BOOLEAN NOT NULL DEFAULT false,
    "status" "SyncRunStatus" NOT NULL DEFAULT 'RUNNING',
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "file_e_tag" TEXT,
    "file_last_modified_at" TIMESTAMPTZ(3),
    "template_version" TEXT,
    "counts" JSONB NOT NULL DEFAULT '{}',
    "reject_reason" JSONB,
    "file_warnings" JSONB NOT NULL DEFAULT '[]',
    "created_project" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_holds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sync_run_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "legacy_rows_to_retire" INTEGER,
    "decision" "HoldDecision" NOT NULL DEFAULT 'PENDING',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_holds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "row_warnings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sync_run_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "project_id" UUID,
    "log_type" "LogType" NOT NULL,
    "row_number" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "field" TEXT,
    "message" TEXT NOT NULL,
    "details" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "row_warnings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skipped_rows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sync_run_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "row_number" INTEGER NOT NULL,
    "ref" TEXT,
    "reason" TEXT NOT NULL,
    "fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "skipped_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submittal_rows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "log_type" "LogType" NOT NULL,
    "source" "RowSource" NOT NULL DEFAULT 'UNIFIED',
    "source_file_id" UUID NOT NULL,
    "sheet" TEXT NOT NULL,
    "row_number" INTEGER NOT NULL,
    "row_key" TEXT NOT NULL,
    "submittal_ref" TEXT NOT NULL,
    "rev" INTEGER NOT NULL,
    "dup_seq" INTEGER NOT NULL DEFAULT 0,
    "folder_link" TEXT,
    "subcontractor" TEXT,
    "subcon_transmittal_no" TEXT,
    "workflow_ref" TEXT,
    "planned_submission_date" DATE,
    "date_submitted" DATE,
    "date_returned" DATE,
    "consultant_code" TEXT,
    "remarks" TEXT,
    "overdue_days" INTEGER,
    "overdue_source" "OverdueSource" NOT NULL DEFAULT 'EXCEL',
    "category" TEXT,
    "location_1" TEXT,
    "location_2" TEXT,
    "location_3" TEXT,
    "title" TEXT,
    "drawing_no" TEXT,
    "drawing_title" TEXT,
    "sheet_count" INTEGER,
    "clear_copy" TEXT,
    "bbs" TEXT,
    "material_item" TEXT,
    "material_description" TEXT,
    "manufacturer" TEXT,
    "date_received_from_subcon" DATE,
    "consultant_response_ref" TEXT,
    "next_action" TEXT,
    "sample_required" TEXT,
    "sample_ref" TEXT,
    "sustainability_review" TEXT,
    "transmittal_to_subcon" TEXT,
    "date_sent_to_subcon" DATE,
    "custom_fields" JSONB NOT NULL DEFAULT '{}',
    "drawings" JSONB NOT NULL DEFAULT '[]',
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "overrides" JSONB NOT NULL DEFAULT '{}',
    "revision_state" "RevisionState" NOT NULL DEFAULT 'L',
    "status" TEXT,
    "discipline" TEXT,
    "group_name" TEXT,
    "removed_at" TIMESTAMPTZ(3),
    "removed_by_sync_run_id" UUID,
    "retired_at" TIMESTAMPTZ(3),
    "retired_by_sync_run_id" UUID,
    "last_sync_run_id" UUID,
    "search_text" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "submittal_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corrections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "submittal_id" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "excel_value" JSONB,
    "corrected_value" JSONB,
    "reason" TEXT NOT NULL,
    "status" "CorrectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "resolution" "CorrectionResolution",
    "conflict_excel_value" JSONB,
    "resolution_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),
    "resolved_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "submittal_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "submittal_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "sha256" TEXT,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issues" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "type" "IssueType" NOT NULL,
    "title" TEXT NOT NULL,
    "building_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL,
    "issued_at" DATE,
    "action_by" TEXT,
    "target_date" DATE,
    "suggestion" TEXT,
    "letter_reference" TEXT,
    "ei_no" TEXT,
    "risk" TEXT,
    "affected_activities" TEXT,
    "originator" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "month_snapshots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "log_type" "LogType" NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "version" INTEGER NOT NULL,
    "trigger" "SnapshotTrigger" NOT NULL,
    "reason" TEXT,
    "closed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_by" UUID NOT NULL,
    "report_date" DATE NOT NULL,
    "rejection_target" DECIMAL(5,4) NOT NULL,
    "review_days_rev0" INTEGER NOT NULL,
    "review_days_resubmission" INTEGER NOT NULL,
    "kpis" JSONB NOT NULL,
    "subcontractors" JSONB NOT NULL DEFAULT '[]',
    "breakdowns" JSONB NOT NULL DEFAULT '{}',
    "monthly_progress" JSONB NOT NULL,
    "source_files" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "month_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "month_snapshot_rows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "snapshot_id" UUID NOT NULL,
    "submittal_id" UUID,
    "seq" INTEGER NOT NULL,
    "submittal_ref" TEXT NOT NULL,
    "rev" INTEGER NOT NULL,
    "status" TEXT,
    "discipline" TEXT,
    "subcontractor" TEXT,
    "data" JSONB NOT NULL,

    CONSTRAINT "month_snapshot_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "ip" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE INDEX "login_attempts_email_attempted_at_idx" ON "login_attempts"("email", "attempted_at");

-- CreateIndex
CREATE INDEX "login_attempts_user_id_attempted_at_idx" ON "login_attempts"("user_id", "attempted_at");

-- CreateIndex
CREATE UNIQUE INDEX "template_versions_code_key" ON "template_versions"("code");

-- CreateIndex
CREATE INDEX "reference_sets_project_id_idx" ON "reference_sets"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "reference_sets_template_version_id_scope_key_key" ON "reference_sets"("template_version_id", "scope_key");

-- CreateIndex
CREATE UNIQUE INDEX "disciplines_reference_set_id_code_key" ON "disciplines"("reference_set_id", "code");

-- CreateIndex
CREATE INDEX "category_groups_reference_set_id_code_idx" ON "category_groups"("reference_set_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "category_groups_reference_set_id_name_key" ON "category_groups"("reference_set_id", "name");

-- CreateIndex
CREATE INDEX "categories_group_id_idx" ON "categories"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_reference_set_id_name_key" ON "categories"("reference_set_id", "name");

-- CreateIndex
CREATE INDEX "material_items_category_id_idx" ON "material_items"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "material_items_reference_set_id_name_key" ON "material_items"("reference_set_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "status_codes_reference_set_id_code_key" ON "status_codes"("reference_set_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "mapping_profiles_code_key" ON "mapping_profiles"("code");

-- CreateIndex
CREATE INDEX "mapping_profiles_kind_active_idx" ON "mapping_profiles"("kind", "active");

-- CreateIndex
CREATE UNIQUE INDEX "projects_code_key" ON "projects"("code");

-- CreateIndex
CREATE INDEX "projects_status_idx" ON "projects"("status");

-- CreateIndex
CREATE INDEX "project_members_user_id_idx" ON "project_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_members_project_id_user_id_key" ON "project_members"("project_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "location_values_project_id_line_value_key" ON "location_values"("project_id", "line", "value");

-- CreateIndex
CREATE INDEX "source_files_project_id_log_type_source_status_idx" ON "source_files"("project_id", "log_type", "source", "status");

-- CreateIndex
CREATE INDEX "source_files_sharepoint_item_id_idx" ON "source_files"("sharepoint_item_id");

-- CreateIndex
CREATE INDEX "sync_runs_file_id_started_at_idx" ON "sync_runs"("file_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "sync_runs_project_id_started_at_idx" ON "sync_runs"("project_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "sync_runs_status_idx" ON "sync_runs"("status");

-- CreateIndex
CREATE INDEX "sync_holds_decision_idx" ON "sync_holds"("decision");

-- CreateIndex
CREATE UNIQUE INDEX "sync_holds_sync_run_id_code_key" ON "sync_holds"("sync_run_id", "code");

-- CreateIndex
CREATE INDEX "row_warnings_sync_run_id_row_number_idx" ON "row_warnings"("sync_run_id", "row_number");

-- CreateIndex
CREATE INDEX "row_warnings_project_id_code_idx" ON "row_warnings"("project_id", "code");

-- CreateIndex
CREATE INDEX "skipped_rows_sync_run_id_row_number_idx" ON "skipped_rows"("sync_run_id", "row_number");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_submittal_ref_rev_idx" ON "submittal_rows"("project_id", "log_type", "submittal_ref", "rev");

-- CreateIndex
CREATE INDEX "submittal_rows_source_file_id_idx" ON "submittal_rows"("source_file_id");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_revision_state_status_idx" ON "submittal_rows"("project_id", "log_type", "revision_state", "status");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_discipline_idx" ON "submittal_rows"("project_id", "log_type", "discipline");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_group_name_idx" ON "submittal_rows"("project_id", "log_type", "group_name");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_category_idx" ON "submittal_rows"("project_id", "log_type", "category");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_subcontractor_idx" ON "submittal_rows"("project_id", "log_type", "subcontractor");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_location_1_idx" ON "submittal_rows"("project_id", "log_type", "location_1");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_location_2_idx" ON "submittal_rows"("project_id", "log_type", "location_2");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_location_3_idx" ON "submittal_rows"("project_id", "log_type", "location_3");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_date_submitted_idx" ON "submittal_rows"("project_id", "log_type", "date_submitted");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_date_returned_idx" ON "submittal_rows"("project_id", "log_type", "date_returned");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_log_type_planned_submission_date_idx" ON "submittal_rows"("project_id", "log_type", "planned_submission_date");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_retired_at_idx" ON "submittal_rows"("project_id", "retired_at");

-- CreateIndex
CREATE INDEX "submittal_rows_project_id_removed_at_idx" ON "submittal_rows"("project_id", "removed_at");

-- CreateIndex
CREATE INDEX "submittal_rows_search_text_idx" ON "submittal_rows" USING GIN ("search_text" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "submittal_rows_project_id_row_key_key" ON "submittal_rows"("project_id", "row_key");

-- CreateIndex
CREATE INDEX "corrections_submittal_id_status_idx" ON "corrections"("submittal_id", "status");

-- CreateIndex
CREATE INDEX "corrections_project_id_status_idx" ON "corrections"("project_id", "status");

-- CreateIndex
CREATE INDEX "corrections_project_id_created_at_idx" ON "corrections"("project_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "comments_submittal_id_created_at_idx" ON "comments"("submittal_id", "created_at");

-- CreateIndex
CREATE INDEX "attachments_submittal_id_idx" ON "attachments"("submittal_id");

-- CreateIndex
CREATE INDEX "issues_project_id_type_status_idx" ON "issues"("project_id", "type", "status");

-- CreateIndex
CREATE INDEX "issues_project_id_target_date_idx" ON "issues"("project_id", "target_date");

-- CreateIndex
CREATE INDEX "month_snapshots_month_idx" ON "month_snapshots"("month");

-- CreateIndex
CREATE UNIQUE INDEX "month_snapshots_project_id_log_type_month_version_key" ON "month_snapshots"("project_id", "log_type", "month", "version");

-- CreateIndex
CREATE INDEX "month_snapshot_rows_snapshot_id_status_idx" ON "month_snapshot_rows"("snapshot_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "month_snapshot_rows_snapshot_id_seq_key" ON "month_snapshot_rows"("snapshot_id", "seq");

-- CreateIndex
CREATE INDEX "audit_log_project_id_created_at_idx" ON "audit_log"("project_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_log_entity_type_entity_id_idx" ON "audit_log"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_log_actor_id_created_at_idx" ON "audit_log"("actor_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reference_sets" ADD CONSTRAINT "reference_sets_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reference_sets" ADD CONSTRAINT "reference_sets_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disciplines" ADD CONSTRAINT "disciplines_reference_set_id_fkey" FOREIGN KEY ("reference_set_id") REFERENCES "reference_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_groups" ADD CONSTRAINT "category_groups_reference_set_id_fkey" FOREIGN KEY ("reference_set_id") REFERENCES "reference_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_reference_set_id_fkey" FOREIGN KEY ("reference_set_id") REFERENCES "reference_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "category_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_default_discipline_id_fkey" FOREIGN KEY ("default_discipline_id") REFERENCES "disciplines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_items" ADD CONSTRAINT "material_items_reference_set_id_fkey" FOREIGN KEY ("reference_set_id") REFERENCES "reference_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_items" ADD CONSTRAINT "material_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_codes" ADD CONSTRAINT "status_codes_reference_set_id_fkey" FOREIGN KEY ("reference_set_id") REFERENCES "reference_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mapping_profiles" ADD CONSTRAINT "mapping_profiles_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_values" ADD CONSTRAINT "location_values_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "mapping_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "source_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_holds" ADD CONSTRAINT "sync_holds_sync_run_id_fkey" FOREIGN KEY ("sync_run_id") REFERENCES "sync_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "row_warnings" ADD CONSTRAINT "row_warnings_sync_run_id_fkey" FOREIGN KEY ("sync_run_id") REFERENCES "sync_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skipped_rows" ADD CONSTRAINT "skipped_rows_sync_run_id_fkey" FOREIGN KEY ("sync_run_id") REFERENCES "sync_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_source_file_id_fkey" FOREIGN KEY ("source_file_id") REFERENCES "source_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_submittal_id_fkey" FOREIGN KEY ("submittal_id") REFERENCES "submittal_rows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_submittal_id_fkey" FOREIGN KEY ("submittal_id") REFERENCES "submittal_rows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_submittal_id_fkey" FOREIGN KEY ("submittal_id") REFERENCES "submittal_rows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "month_snapshots" ADD CONSTRAINT "month_snapshots_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "month_snapshot_rows" ADD CONSTRAINT "month_snapshot_rows_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "month_snapshots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

