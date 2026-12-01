-- AlterTable
ALTER TABLE "cloudinary_cleanup_tasks" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "notification_email_deliveries" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "notification_email_events" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "notification_outbox" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "notification_preferences" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "notifications" ALTER COLUMN "id" DROP DEFAULT;

-- RenameIndex
ALTER INDEX "notification_email_deliveries_status_nextAttemptAt_createdAt_id" RENAME TO "notification_email_deliveries_status_nextAttemptAt_createdA_idx";

-- RenameIndex
ALTER INDEX "staff_invitation_acceptance_sessions_expiresAt_consumedAt_revok" RENAME TO "staff_invitation_acceptance_sessions_expiresAt_consumedAt_r_idx";
