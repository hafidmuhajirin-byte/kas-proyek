-- CreateTable
CREATE TABLE `ProjectCashLoan` (
    `id` VARCHAR(191) NOT NULL,
    `year` INTEGER NOT NULL,
    `month` INTEGER NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `amount` INTEGER NOT NULL,
    `agreementNo` VARCHAR(64) NOT NULL,
    `lenderName` VARCHAR(150) NOT NULL,
    `lenderNip` VARCHAR(64) NULL,
    `borrowerName` VARCHAR(150) NOT NULL,
    `borrowerNip` VARCHAR(64) NULL,
    `status` ENUM('DRAFT', 'APPROVED') NOT NULL DEFAULT 'DRAFT',
    `approvedAt` DATETIME(3) NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `approvedById` VARCHAR(191) NULL,

    INDEX `ProjectCashLoan_projectId_idx`(`projectId`),
    INDEX `ProjectCashLoan_status_idx`(`status`),
    INDEX `ProjectCashLoan_approvedById_idx`(`approvedById`),
    UNIQUE INDEX `ProjectCashLoan_projectId_year_month_key`(`projectId`, `year`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ProjectCashLoan` ADD CONSTRAINT `ProjectCashLoan_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectCashLoan` ADD CONSTRAINT `ProjectCashLoan_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
