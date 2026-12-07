-- AlterTable
ALTER TABLE `Transaction` ADD COLUMN `isSchoolCarry` BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX `Transaction_isSchoolCarry_idx` ON `Transaction`(`isSchoolCarry`);
