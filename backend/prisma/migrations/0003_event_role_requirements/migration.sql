-- CreateTable
CREATE TABLE "event_role_requirements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "event_id" UUID NOT NULL,
    "category_name" VARCHAR(120) NOT NULL,
    "category_slug" VARCHAR(120) NOT NULL,
    "workers_needed" INTEGER NOT NULL,
    "confirmed_count" INTEGER NOT NULL DEFAULT 0,
    "salary_amount" DECIMAL(10,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_role_requirements_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "event_applications"
ADD COLUMN "applied_role_slug" VARCHAR(120),
ADD COLUMN "applied_role_name" VARCHAR(120),
ADD COLUMN "applied_salary" DECIMAL(10,2);

-- CreateIndex
CREATE INDEX "event_role_requirements_event_id_idx" ON "event_role_requirements"("event_id");

-- CreateIndex
CREATE UNIQUE INDEX "event_role_requirements_event_id_category_slug_key" ON "event_role_requirements"("event_id", "category_slug");

-- AddForeignKey
ALTER TABLE "event_role_requirements" ADD CONSTRAINT "event_role_requirements_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

