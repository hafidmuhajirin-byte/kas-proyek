-- Role Pengawas: khusus dokumentasi foto pekerjaan per sudut
ALTER TABLE `User` MODIFY COLUMN `role` ENUM('OWNER', 'ADMIN', 'ADMIN_PROYEK', 'LPJ_VIEWER', 'MANDOR', 'PELAKSANA', 'ADM_FOTO', 'PENGAWAS') NOT NULL DEFAULT 'MANDOR';

-- Master global menu pekerjaan (dikelola AdminOK)
CREATE TABLE `WorkMenu` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `unitLabel` VARCHAR(191) NULL,
    `defaultAngles` VARCHAR(191) NOT NULL DEFAULT 'DEPAN,KANAN,KIRI,BELAKANG,DALAM',
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `WorkMenu_name_key`(`name`),
    INDEX `WorkMenu_sortOrder_idx`(`sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Menu pekerjaan yang dipakai pada satu proyek
CREATE TABLE `ProjectWork` (
    `id` VARCHAR(191) NOT NULL,
    `angles` VARCHAR(191) NOT NULL DEFAULT 'DEPAN,KANAN,KIRI,BELAKANG,DALAM',
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `workMenuId` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `ProjectWork_projectId_workMenuId_key`(`projectId`, `workMenuId`),
    INDEX `ProjectWork_projectId_idx`(`projectId`),
    INDEX `ProjectWork_workMenuId_idx`(`workMenuId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Unit/objek yang difoto, mis. "Ruang Kelas 1"
CREATE TABLE `ProjectWorkUnit` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `projectWorkId` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `ProjectWorkUnit_projectWorkId_name_key`(`projectWorkId`, `name`),
    INDEX `ProjectWorkUnit_projectWorkId_idx`(`projectWorkId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ProjectWork` ADD CONSTRAINT `ProjectWork_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ProjectWork` ADD CONSTRAINT `ProjectWork_workMenuId_fkey` FOREIGN KEY (`workMenuId`) REFERENCES `WorkMenu`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProjectWorkUnit` ADD CONSTRAINT `ProjectWorkUnit_projectWorkId_fkey` FOREIGN KEY (`projectWorkId`) REFERENCES `ProjectWork`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Perluas foto lokasi: sudut, penanda acuan, arah kompas, dan kaitan ke unit
ALTER TABLE `ProjectSitePhoto`
    ADD COLUMN `angle` ENUM('DEPAN', 'KANAN', 'KIRI', 'BELAKANG', 'DALAM', 'LAINNYA') NULL,
    ADD COLUMN `isReference` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `headingDeg` DOUBLE NULL,
    ADD COLUMN `workUnitId` VARCHAR(191) NULL;

CREATE INDEX `ProjectSitePhoto_workUnitId_angle_idx` ON `ProjectSitePhoto`(`workUnitId`, `angle`);

ALTER TABLE `ProjectSitePhoto` ADD CONSTRAINT `ProjectSitePhoto_workUnitId_fkey` FOREIGN KEY (`workUnitId`) REFERENCES `ProjectWorkUnit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Data awal 11 menu pekerjaan
INSERT INTO `WorkMenu` (`id`, `name`, `unitLabel`, `defaultAngles`, `sortOrder`, `active`, `createdAt`, `updatedAt`) VALUES
('wm_rehab_kelas',      'Rehabilitasi Ruang Kelas',        'Ruang Kelas',   'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 1,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_rehab_admin',      'Rehab Ruang Administrasi',        'Ruang',         'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 2,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_rehab_toilet',     'Rehab Toilet',                    'Toilet',        'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 3,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_rehab_uks',        'Rehab UKS',                       'Ruang UKS',     'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 4,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_rehab_lab',        'Rehab Ruang Laboratorium',        'Ruang Lab',     'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 5,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_bangun_kelas',     'Pembangunan Ruang Kelas Baru',    'Ruang Kelas',   'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 6,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_bangun_toilet',    'Pembangunan Toilet Baru',         'Toilet',        'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 7,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_bangun_bermain',   'Pembangunan Area Bermain Luar',   'Area',          'DEPAN,KANAN,KIRI,BELAKANG',       8,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_bangun_guru',      'Pembangunan Ruang Guru/Administrasi', 'Ruang',     'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 9,  true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_penataan_lahan',   'Penataan Lahan',                  'Area',          'DEPAN,KANAN,KIRI,BELAKANG',       10, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
('wm_sanitasi',         'Sanitasi',                        'Titik',         'DEPAN,KANAN,KIRI,BELAKANG,DALAM', 11, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3));
