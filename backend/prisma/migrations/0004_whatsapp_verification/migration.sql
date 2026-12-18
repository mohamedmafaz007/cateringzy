-- CreateEnum
CREATE TYPE "WhatsappVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'CONSUMED', 'EXPIRED');

-- CreateTable
CREATE TABLE "whatsapp_verification_challenges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "pending_session_id" VARCHAR(64) NOT NULL,
    "session_token_hash" VARCHAR(64) NOT NULL,
    "user_id" UUID,
    "purpose" "OtpPurpose" NOT NULL,
    "phone_e164" VARCHAR(20) NOT NULL,
    "phone_digits" VARCHAR(20) NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "status_token_hash" VARCHAR(64) NOT NULL,
    "client_ip" VARCHAR(64) NOT NULL,
    "status" "WhatsappVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "last_failure_hint" VARCHAR(40),
    "matched_message_id" VARCHAR(180),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3),
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_verification_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_webhook_events" (
    "message_id" VARCHAR(180) NOT NULL,
    "waba_id" VARCHAR(64),
    "phone_number_id" VARCHAR(64),
    "outcome" VARCHAR(40) NOT NULL,
    "challenge_id" UUID,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_webhook_events_pkey" PRIMARY KEY ("message_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_verification_challenges_code_hash_key" ON "whatsapp_verification_challenges"("code_hash");

-- CreateIndex
CREATE INDEX "whatsapp_verification_challenges_phone_e164_created_at_idx" ON "whatsapp_verification_challenges"("phone_e164", "created_at");

-- CreateIndex
CREATE INDEX "whatsapp_verification_challenges_phone_digits_status_idx" ON "whatsapp_verification_challenges"("phone_digits", "status");

-- CreateIndex
CREATE INDEX "whatsapp_verification_challenges_client_ip_created_at_idx" ON "whatsapp_verification_challenges"("client_ip", "created_at");

-- CreateIndex
CREATE INDEX "whatsapp_verification_challenges_pending_session_id_purpose_idx" ON "whatsapp_verification_challenges"("pending_session_id", "purpose");

-- CreateIndex
CREATE INDEX "whatsapp_verification_challenges_user_id_purpose_idx" ON "whatsapp_verification_challenges"("user_id", "purpose");

-- CreateIndex
CREATE INDEX "whatsapp_verification_challenges_expires_at_status_idx" ON "whatsapp_verification_challenges"("expires_at", "status");

-- CreateIndex
CREATE INDEX "whatsapp_webhook_events_expires_at_idx" ON "whatsapp_webhook_events"("expires_at");

-- AddForeignKey
ALTER TABLE "whatsapp_verification_challenges" ADD CONSTRAINT "whatsapp_verification_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

