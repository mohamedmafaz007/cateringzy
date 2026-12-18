-- Cateringzy Initial Production Schema Migration (PostgreSQL / Neon DB)
-- CreateExtension (pgcrypto is built-in/supported on Neon PostgreSQL for gen_random_uuid)

CREATE TYPE "UserRole" AS ENUM ('OWNER', 'WORKER', 'ADMIN');
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DEACTIVATED');
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY');
CREATE TYPE "SalaryBasis" AS ENUM ('PER_HOUR', 'PER_SHIFT', 'PER_DAY');
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'PAUSED', 'ONGOING', 'COMPLETED', 'CANCELLED');
CREATE TYPE "ApplicationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'COMPLETED');
CREATE TYPE "AttendanceStatus" AS ENUM ('UNMARKED', 'PRESENT', 'ABSENT');
CREATE TYPE "NotificationType" AS ENUM (
  'NEW_APPLICATION',
  'APPLICATION_SUBMITTED',
  'APPLICATION_ACCEPTED',
  'APPLICATION_REJECTED',
  'APPLICATION_WITHDRAWN',
  'ACCEPTED_WORKER_CANCELLED',
  'EVENT_UPDATED',
  'EVENT_CANCELLED',
  'EVENT_REMINDER',
  'EVENT_COMPLETED',
  'ATTENDANCE_MARKED',
  'ACCOUNT_STATUS',
  'SYSTEM'
);
CREATE TYPE "DevicePlatform" AS ENUM ('ANDROID', 'IOS', 'WEB');
CREATE TYPE "ReportTargetType" AS ENUM ('USER', 'EVENT');
CREATE TYPE "ReportStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED');
CREATE TYPE "OtpPurpose" AS ENUM ('REGISTER', 'LOGIN', 'PASSWORD_RESET');

CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "role" "UserRole" NOT NULL,
  "mobile_number" VARCHAR(20) NOT NULL,
  "email" VARCHAR(255),
  "password_hash" VARCHAR(255) NOT NULL,
  "is_mobile_verified" BOOLEAN NOT NULL DEFAULT false,
  "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
  "failed_login_count" INTEGER NOT NULL DEFAULT 0,
  "locked_until" TIMESTAMP(3),
  "last_login_at" TIMESTAMP(3),
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "owner_profiles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "full_name" VARCHAR(120) NOT NULL,
  "business_name" VARCHAR(160) NOT NULL,
  "business_address" TEXT NOT NULL,
  "city" VARCHAR(100),
  "state" VARCHAR(100),
  "postal_code" VARCHAR(20),
  "business_description" TEXT,
  "profile_image_url" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "owner_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "worker_profiles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "full_name" VARCHAR(120) NOT NULL,
  "profile_image_url" TEXT,
  "date_of_birth" DATE,
  "age" INTEGER,
  "gender" "Gender",
  "current_location" VARCHAR(160) NOT NULL,
  "city" VARCHAR(100),
  "state" VARCHAR(100),
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "address" TEXT NOT NULL,
  "experience_years" INTEGER NOT NULL DEFAULT 0,
  "previous_experience" TEXT,
  "languages_known" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "emergency_contact_name" VARCHAR(120),
  "emergency_contact_phone" VARCHAR(20),
  "profile_completion_percent" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "worker_profiles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "worker_profiles_experience_check" CHECK ("experience_years" >= 0),
  CONSTRAINT "worker_profiles_completion_check" CHECK ("profile_completion_percent" >= 0 AND "profile_completion_percent" <= 100)
);

CREATE TABLE "worker_categories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(100) NOT NULL,
  "slug" VARCHAR(100) NOT NULL,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "worker_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "worker_category_assignments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "worker_profile_id" UUID NOT NULL,
  "worker_category_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "worker_category_assignments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "event_categories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(100) NOT NULL,
  "slug" VARCHAR(100) NOT NULL,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "event_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "owner_profile_id" UUID NOT NULL,
  "event_category_id" UUID NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "description" TEXT NOT NULL,
  "event_date" DATE NOT NULL,
  "start_time" VARCHAR(16) NOT NULL,
  "end_time" VARCHAR(16) NOT NULL,
  "venue_name" VARCHAR(180) NOT NULL,
  "address" TEXT NOT NULL,
  "city" VARCHAR(100) NOT NULL,
  "state" VARCHAR(100) NOT NULL,
  "postal_code" VARCHAR(20) NOT NULL,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "workers_required" INTEGER NOT NULL,
  "confirmed_workers_count" INTEGER NOT NULL DEFAULT 0,
  "worker_categories_needed" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "min_experience_years" INTEGER NOT NULL DEFAULT 0,
  "salary_amount" DECIMAL(10,2) NOT NULL,
  "salary_basis" "SalaryBasis" NOT NULL,
  "food_available" BOOLEAN NOT NULL DEFAULT false,
  "uniform_available" BOOLEAN NOT NULL DEFAULT false,
  "accommodation_available" BOOLEAN NOT NULL DEFAULT false,
  "additional_instructions" TEXT,
  "application_closing_date" TIMESTAMP(3) NOT NULL,
  "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
  "cancellation_reason" TEXT,
  "published_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "events_workers_required_check" CHECK ("workers_required" > 0),
  CONSTRAINT "events_confirmed_workers_check" CHECK ("confirmed_workers_count" >= 0 AND "confirmed_workers_count" <= "workers_required"),
  CONSTRAINT "events_salary_check" CHECK ("salary_amount" >= 0)
);

CREATE TABLE "event_applications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL,
  "worker_profile_id" UUID NOT NULL,
  "status" "ApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "cover_note" TEXT,
  "rejection_reason" TEXT,
  "withdrawal_reason" TEXT,
  "applied_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_at" TIMESTAMP(3),
  "withdrawn_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "event_applications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "event_attendance" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL,
  "application_id" UUID NOT NULL,
  "worker_profile_id" UUID NOT NULL,
  "status" "AttendanceStatus" NOT NULL DEFAULT 'UNMARKED',
  "notes" TEXT,
  "marked_by_user_id" UUID,
  "marked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "event_attendance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "type" "NotificationType" NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "body" TEXT NOT NULL,
  "data" JSONB,
  "is_read" BOOLEAN NOT NULL DEFAULT false,
  "read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "device_tokens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "token" VARCHAR(512) NOT NULL,
  "platform" "DevicePlatform" NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "event_status_history" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL,
  "from_status" "EventStatus",
  "to_status" "EventStatus" NOT NULL,
  "changed_by_user_id" UUID,
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "event_status_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "application_status_history" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "application_id" UUID NOT NULL,
  "from_status" "ApplicationStatus",
  "to_status" "ApplicationStatus" NOT NULL,
  "changed_by_user_id" UUID,
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "application_status_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reporter_user_id" UUID NOT NULL,
  "target_type" "ReportTargetType" NOT NULL,
  "target_user_id" UUID,
  "target_event_id" UUID,
  "reason" VARCHAR(180) NOT NULL,
  "details" TEXT,
  "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
  "admin_notes" TEXT,
  "resolved_by_user_id" UUID,
  "resolved_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "account_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "refresh_token_hash" VARCHAR(255) NOT NULL,
  "device_info" VARCHAR(255),
  "ip_address" VARCHAR(64),
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "otp_verifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "mobile_number" VARCHAR(20) NOT NULL,
  "purpose" "OtpPurpose" NOT NULL,
  "otp_hash" VARCHAR(255) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "otp_verifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "actor_user_id" UUID,
  "action" VARCHAR(120) NOT NULL,
  "entity_type" VARCHAR(80) NOT NULL,
  "entity_id" VARCHAR(80),
  "metadata" JSONB,
  "ip_address" VARCHAR(64),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- Unique & Secondary Indexes
CREATE UNIQUE INDEX "users_mobile_number_key" ON "users"("mobile_number");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_role_status_idx" ON "users"("role", "status");
CREATE INDEX "users_deleted_at_idx" ON "users"("deleted_at");

CREATE UNIQUE INDEX "owner_profiles_user_id_key" ON "owner_profiles"("user_id");
CREATE INDEX "owner_profiles_business_name_idx" ON "owner_profiles"("business_name");
CREATE INDEX "owner_profiles_city_idx" ON "owner_profiles"("city");

CREATE UNIQUE INDEX "worker_profiles_user_id_key" ON "worker_profiles"("user_id");
CREATE INDEX "worker_profiles_city_idx" ON "worker_profiles"("city");
CREATE INDEX "worker_profiles_experience_years_idx" ON "worker_profiles"("experience_years");
CREATE INDEX "worker_profiles_latitude_longitude_idx" ON "worker_profiles"("latitude", "longitude");

CREATE UNIQUE INDEX "worker_categories_name_key" ON "worker_categories"("name");
CREATE UNIQUE INDEX "worker_categories_slug_key" ON "worker_categories"("slug");
CREATE UNIQUE INDEX "worker_category_assignments_worker_profile_id_worker_category_id_key" ON "worker_category_assignments"("worker_profile_id", "worker_category_id");
CREATE INDEX "worker_category_assignments_worker_category_id_idx" ON "worker_category_assignments"("worker_category_id");

CREATE UNIQUE INDEX "event_categories_name_key" ON "event_categories"("name");
CREATE UNIQUE INDEX "event_categories_slug_key" ON "event_categories"("slug");

CREATE INDEX "events_owner_profile_id_status_idx" ON "events"("owner_profile_id", "status");
CREATE INDEX "events_status_event_date_idx" ON "events"("status", "event_date");
CREATE INDEX "events_city_status_idx" ON "events"("city", "status");
CREATE INDEX "events_event_category_id_idx" ON "events"("event_category_id");
CREATE INDEX "events_application_closing_date_idx" ON "events"("application_closing_date");
CREATE INDEX "events_latitude_longitude_idx" ON "events"("latitude", "longitude");
CREATE INDEX "events_deleted_at_idx" ON "events"("deleted_at");

CREATE UNIQUE INDEX "event_applications_event_id_worker_profile_id_key" ON "event_applications"("event_id", "worker_profile_id");
CREATE INDEX "event_applications_event_id_status_idx" ON "event_applications"("event_id", "status");
CREATE INDEX "event_applications_worker_profile_id_status_idx" ON "event_applications"("worker_profile_id", "status");

CREATE UNIQUE INDEX "event_attendance_application_id_key" ON "event_attendance"("application_id");
CREATE UNIQUE INDEX "event_attendance_event_id_worker_profile_id_key" ON "event_attendance"("event_id", "worker_profile_id");
CREATE INDEX "event_attendance_event_id_status_idx" ON "event_attendance"("event_id", "status");

CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at");
CREATE UNIQUE INDEX "device_tokens_token_key" ON "device_tokens"("token");
CREATE INDEX "device_tokens_user_id_is_active_idx" ON "device_tokens"("user_id", "is_active");

CREATE INDEX "event_status_history_event_id_created_at_idx" ON "event_status_history"("event_id", "created_at");
CREATE INDEX "application_status_history_application_id_created_at_idx" ON "application_status_history"("application_id", "created_at");

CREATE INDEX "reports_status_created_at_idx" ON "reports"("status", "created_at");
CREATE INDEX "reports_reporter_user_id_idx" ON "reports"("reporter_user_id");

CREATE INDEX "account_sessions_user_id_revoked_at_idx" ON "account_sessions"("user_id", "revoked_at");
CREATE INDEX "account_sessions_expires_at_idx" ON "account_sessions"("expires_at");

CREATE INDEX "otp_verifications_mobile_number_purpose_created_at_idx" ON "otp_verifications"("mobile_number", "purpose", "created_at");

CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at");

-- Foreign Keys
ALTER TABLE "owner_profiles" ADD CONSTRAINT "owner_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "worker_category_assignments" ADD CONSTRAINT "worker_category_assignments_worker_profile_id_fkey" FOREIGN KEY ("worker_profile_id") REFERENCES "worker_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "worker_category_assignments" ADD CONSTRAINT "worker_category_assignments_worker_category_id_fkey" FOREIGN KEY ("worker_category_id") REFERENCES "worker_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "events" ADD CONSTRAINT "events_owner_profile_id_fkey" FOREIGN KEY ("owner_profile_id") REFERENCES "owner_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "events" ADD CONSTRAINT "events_event_category_id_fkey" FOREIGN KEY ("event_category_id") REFERENCES "event_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "event_applications" ADD CONSTRAINT "event_applications_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "event_applications" ADD CONSTRAINT "event_applications_worker_profile_id_fkey" FOREIGN KEY ("worker_profile_id") REFERENCES "worker_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "event_attendance" ADD CONSTRAINT "event_attendance_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "event_attendance" ADD CONSTRAINT "event_attendance_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "event_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "event_attendance" ADD CONSTRAINT "event_attendance_worker_profile_id_fkey" FOREIGN KEY ("worker_profile_id") REFERENCES "worker_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "event_attendance" ADD CONSTRAINT "event_attendance_marked_by_user_id_fkey" FOREIGN KEY ("marked_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "event_status_history" ADD CONSTRAINT "event_status_history_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "event_status_history" ADD CONSTRAINT "event_status_history_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "application_status_history" ADD CONSTRAINT "application_status_history_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "event_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "application_status_history" ADD CONSTRAINT "application_status_history_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_target_event_id_fkey" FOREIGN KEY ("target_event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "account_sessions" ADD CONSTRAINT "account_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

