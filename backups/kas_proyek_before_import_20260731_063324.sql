-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)
--
-- Host: 127.0.0.1    Database: kas_proyek
-- ------------------------------------------------------
-- Server version	8.0.46-0ubuntu0.24.04.3

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `CashSource`
--

DROP TABLE IF EXISTS `CashSource`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `CashSource` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `type` enum('BANK','CASH','CLIENT_TRANSFER','OTHER') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OTHER',
  `accountNumber` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `CashSource`
--

LOCK TABLES `CashSource` WRITE;
/*!40000 ALTER TABLE `CashSource` DISABLE KEYS */;
INSERT INTO `CashSource` VALUES ('cms7tq4200003w9squthkws8o','Kas Tunai','CASH',NULL,NULL,'2026-07-30 18:05:05.928','2026-07-30 18:05:05.928'),('cms7tq42v0004w9sqbi68ul7e','Bank','BANK',NULL,NULL,'2026-07-30 18:05:05.959','2026-07-30 18:05:05.959');
/*!40000 ALTER TABLE `CashSource` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `CashTransfer`
--

DROP TABLE IF EXISTS `CashTransfer`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `CashTransfer` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `date` datetime(3) NOT NULL,
  `amount` int NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `proofUrl` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `fromCashSourceId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `toCashSourceId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdById` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  KEY `CashTransfer_date_idx` (`date`),
  KEY `CashTransfer_fromCashSourceId_idx` (`fromCashSourceId`),
  KEY `CashTransfer_toCashSourceId_idx` (`toCashSourceId`),
  KEY `CashTransfer_createdById_fkey` (`createdById`),
  CONSTRAINT `CashTransfer_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `CashTransfer_fromCashSourceId_fkey` FOREIGN KEY (`fromCashSourceId`) REFERENCES `CashSource` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `CashTransfer_toCashSourceId_fkey` FOREIGN KEY (`toCashSourceId`) REFERENCES `CashSource` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `CashTransfer`
--

LOCK TABLES `CashTransfer` WRITE;
/*!40000 ALTER TABLE `CashTransfer` DISABLE KEYS */;
/*!40000 ALTER TABLE `CashTransfer` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Category`
--

DROP TABLE IF EXISTS `Category`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Category` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `type` enum('INCOME','EXPENSE') COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Category_name_type_key` (`name`,`type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Category`
--

LOCK TABLES `Category` WRITE;
/*!40000 ALTER TABLE `Category` DISABLE KEYS */;
INSERT INTO `Category` VALUES ('cms7tq43q0005w9sqv51lj73j','Pembayaran Kas (Permintaan)','INCOME','2026-07-30 18:05:05.990','2026-07-30 18:05:05.990'),('cms7tq44k0006w9sqmcjea3m4','Termin / DP','INCOME','2026-07-30 18:05:06.020','2026-07-30 18:05:06.020'),('cms7tq45c0007w9sqberc0rdw','Setoran Dana Pribadi','INCOME','2026-07-30 18:05:06.049','2026-07-30 18:05:06.049'),('cms7tq46b0008w9sqip33wgri','Transfer Owner','INCOME','2026-07-30 18:05:06.083','2026-07-30 18:05:06.083'),('cms7tq4740009w9sqlgvdgfdi','Pengambilan Owner (Pribadi)','EXPENSE','2026-07-30 18:05:06.112','2026-07-30 18:05:06.112'),('cms7tq482000aw9sqae2ij9vs','Pencairan ke Mandor','EXPENSE','2026-07-30 18:05:06.146','2026-07-30 18:05:06.146'),('cms7tq48u000bw9sqjsdtr8hj','Material','EXPENSE','2026-07-30 18:05:06.174','2026-07-30 18:05:06.174'),('cms7tq49g000cw9sqn7wjbr7b','Upah','EXPENSE','2026-07-30 18:05:06.196','2026-07-30 18:05:06.196'),('cms7tq4a4000dw9sqb9f40mc4','Transport','EXPENSE','2026-07-30 18:05:06.220','2026-07-30 18:05:06.220'),('cms7tq4ar000ew9sqovy23z23','Operasional','EXPENSE','2026-07-30 18:05:06.243','2026-07-30 18:05:06.243'),('cms7tq4bg000fw9sqscuthtai','Belanja Mandor','EXPENSE','2026-07-30 18:05:06.268','2026-07-30 18:05:06.268'),('cms7tq4c3000gw9sqym3nruld','Dana Perencanaan','EXPENSE','2026-07-30 18:05:06.291','2026-07-30 18:05:06.291'),('cms7tq4cw000hw9sqk37dizmk','Dana Pengawasan','EXPENSE','2026-07-30 18:05:06.320','2026-07-30 18:05:06.320'),('cms7tq4dm000iw9sqbqe6a9s8','Dana Pengelolaan','EXPENSE','2026-07-30 18:05:06.347','2026-07-30 18:05:06.347'),('cms7tq4eh000jw9sqhp6txpka','Pembayaran Pajak','EXPENSE','2026-07-30 18:05:06.377','2026-07-30 18:05:06.377'),('cms7tq4f7000kw9sql6jwl9pe','Dana Pembuatan Laporan','EXPENSE','2026-07-30 18:05:06.403','2026-07-30 18:05:06.403'),('cms7tq4fu000lw9sqg2gffzey','Dana Save','EXPENSE','2026-07-30 18:05:06.426','2026-07-30 18:05:06.426'),('cms7tq4go000mw9sqtusaz5py','Sisa Dana Save ke Kas Besar','EXPENSE','2026-07-30 18:05:06.456','2026-07-30 18:05:06.456'),('cms7tq4ho000nw9sqoa6yc01d','Sisa Dana Sekolah','EXPENSE','2026-07-30 18:05:06.492','2026-07-30 18:05:06.492'),('cms7tq4ij000ow9squb0quv59','Transfer Fee ke Bank Pribadi','EXPENSE','2026-07-30 18:05:06.523','2026-07-30 18:05:06.523'),('cms7tq4jv000pw9sqysk7vf1w','Lainnya','INCOME','2026-07-30 18:05:06.571','2026-07-30 18:05:06.571'),('cms7tq4ko000qw9sq8tnr92aw','Lainnya','EXPENSE','2026-07-30 18:05:06.600','2026-07-30 18:05:06.600');
/*!40000 ALTER TABLE `Category` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Contractor`
--

DROP TABLE IF EXISTS `Contractor`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Contractor` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `agreedAmount` int NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `projectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Contractor_projectId_key` (`projectId`),
  CONSTRAINT `Contractor_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Contractor`
--

LOCK TABLES `Contractor` WRITE;
/*!40000 ALTER TABLE `Contractor` DISABLE KEYS */;
/*!40000 ALTER TABLE `Contractor` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ContractorAdvance`
--

DROP TABLE IF EXISTS `ContractorAdvance`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ContractorAdvance` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `date` datetime(3) NOT NULL,
  `amount` int NOT NULL,
  `fromProjectAmount` int NOT NULL DEFAULT '0',
  `fromGlobalAmount` int NOT NULL DEFAULT '0',
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `proofUrl` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `contractorId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cashSourceId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ContractorAdvance_contractorId_idx` (`contractorId`),
  KEY `ContractorAdvance_date_idx` (`date`),
  KEY `ContractorAdvance_cashSourceId_fkey` (`cashSourceId`),
  CONSTRAINT `ContractorAdvance_cashSourceId_fkey` FOREIGN KEY (`cashSourceId`) REFERENCES `CashSource` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `ContractorAdvance_contractorId_fkey` FOREIGN KEY (`contractorId`) REFERENCES `Contractor` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ContractorAdvance`
--

LOCK TABLES `ContractorAdvance` WRITE;
/*!40000 ALTER TABLE `ContractorAdvance` DISABLE KEYS */;
/*!40000 ALTER TABLE `ContractorAdvance` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ContractorExpense`
--

DROP TABLE IF EXISTS `ContractorExpense`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ContractorExpense` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `date` datetime(3) NOT NULL,
  `amount` int NOT NULL,
  `kind` enum('MATERIAL','WAGES','OTHER') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OTHER',
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `proofUrl` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `contractorId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ContractorExpense_contractorId_idx` (`contractorId`),
  KEY `ContractorExpense_date_idx` (`date`),
  CONSTRAINT `ContractorExpense_contractorId_fkey` FOREIGN KEY (`contractorId`) REFERENCES `Contractor` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ContractorExpense`
--

LOCK TABLES `ContractorExpense` WRITE;
/*!40000 ALTER TABLE `ContractorExpense` DISABLE KEYS */;
/*!40000 ALTER TABLE `ContractorExpense` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `FundingStage`
--

DROP TABLE IF EXISTS `FundingStage`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `FundingStage` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sequence` int NOT NULL DEFAULT '1',
  `percent` int NOT NULL DEFAULT '0',
  `plannedAmount` int NOT NULL DEFAULT '0',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `projectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  KEY `FundingStage_projectId_idx` (`projectId`),
  CONSTRAINT `FundingStage_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `FundingStage`
--

LOCK TABLES `FundingStage` WRITE;
/*!40000 ALTER TABLE `FundingStage` DISABLE KEYS */;
/*!40000 ALTER TABLE `FundingStage` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `MandorDisbursement`
--

DROP TABLE IF EXISTS `MandorDisbursement`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `MandorDisbursement` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `date` datetime(3) NOT NULL,
  `label` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sequence` int NOT NULL DEFAULT '1',
  `amount` int NOT NULL,
  `description` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `proofUrl` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `projectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mandorId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cashSourceId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `transactionId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `MandorDisbursement_transactionId_key` (`transactionId`),
  KEY `MandorDisbursement_projectId_idx` (`projectId`),
  KEY `MandorDisbursement_mandorId_idx` (`mandorId`),
  KEY `MandorDisbursement_date_idx` (`date`),
  KEY `MandorDisbursement_cashSourceId_fkey` (`cashSourceId`),
  CONSTRAINT `MandorDisbursement_cashSourceId_fkey` FOREIGN KEY (`cashSourceId`) REFERENCES `CashSource` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `MandorDisbursement_mandorId_fkey` FOREIGN KEY (`mandorId`) REFERENCES `User` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `MandorDisbursement_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `MandorDisbursement_transactionId_fkey` FOREIGN KEY (`transactionId`) REFERENCES `Transaction` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `MandorDisbursement`
--

LOCK TABLES `MandorDisbursement` WRITE;
/*!40000 ALTER TABLE `MandorDisbursement` DISABLE KEYS */;
/*!40000 ALTER TABLE `MandorDisbursement` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Project`
--

DROP TABLE IF EXISTS `Project`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Project` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `location` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('ACTIVE','COMPLETED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ACTIVE',
  `billingMode` enum('ON_REQUEST','TERMIN_PLAN','PAY_AT_END') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ON_REQUEST',
  `openingBalance` int NOT NULL DEFAULT '0',
  `contractValue` int NOT NULL DEFAULT '0',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `checkPlanning` tinyint(1) NOT NULL DEFAULT '0',
  `checkSupervision` tinyint(1) NOT NULL DEFAULT '0',
  `checkManagement` tinyint(1) NOT NULL DEFAULT '0',
  `checkTax` tinyint(1) NOT NULL DEFAULT '0',
  `checkReporting` tinyint(1) NOT NULL DEFAULT '0',
  `checkContractor` tinyint(1) NOT NULL DEFAULT '0',
  `checkNoRetention` tinyint(1) NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Project`
--

LOCK TABLES `Project` WRITE;
/*!40000 ALTER TABLE `Project` DISABLE KEYS */;
/*!40000 ALTER TABLE `Project` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ProjectAssignment`
--

DROP TABLE IF EXISTS `ProjectAssignment`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ProjectAssignment` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `ProjectAssignment_userId_projectId_key` (`userId`,`projectId`),
  KEY `ProjectAssignment_userId_idx` (`userId`),
  KEY `ProjectAssignment_projectId_idx` (`projectId`),
  CONSTRAINT `ProjectAssignment_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ProjectAssignment_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ProjectAssignment`
--

LOCK TABLES `ProjectAssignment` WRITE;
/*!40000 ALTER TABLE `ProjectAssignment` DISABLE KEYS */;
/*!40000 ALTER TABLE `ProjectAssignment` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ProjectFund`
--

DROP TABLE IF EXISTS `ProjectFund`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ProjectFund` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('PLANNING','SUPERVISION','MANAGEMENT','TAX','REPORTING','SAVE') COLLATE utf8mb4_unicode_ci NOT NULL,
  `plannedAmount` int NOT NULL DEFAULT '0',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `projectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ProjectFund_projectId_kind_key` (`projectId`,`kind`),
  KEY `ProjectFund_projectId_idx` (`projectId`),
  CONSTRAINT `ProjectFund_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ProjectFund`
--

LOCK TABLES `ProjectFund` WRITE;
/*!40000 ALTER TABLE `ProjectFund` DISABLE KEYS */;
/*!40000 ALTER TABLE `ProjectFund` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Transaction`
--

DROP TABLE IF EXISTS `Transaction`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Transaction` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `date` datetime(3) NOT NULL,
  `type` enum('INCOME','EXPENSE') COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` int NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `proofUrl` text COLLATE utf8mb4_unicode_ci,
  `isOwnerPersonal` tinyint(1) NOT NULL DEFAULT '0',
  `isFromGlobalCash` tinyint(1) NOT NULL DEFAULT '0',
  `isFeeTransfer` tinyint(1) NOT NULL DEFAULT '0',
  `isMandorDisbursement` tinyint(1) NOT NULL DEFAULT '0',
  `isMandorExpense` tinyint(1) NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `projectId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cashSourceId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `categoryId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdById` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fundingStageId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `Transaction_date_idx` (`date`),
  KEY `Transaction_projectId_idx` (`projectId`),
  KEY `Transaction_cashSourceId_idx` (`cashSourceId`),
  KEY `Transaction_type_idx` (`type`),
  KEY `Transaction_fundingStageId_idx` (`fundingStageId`),
  KEY `Transaction_isOwnerPersonal_idx` (`isOwnerPersonal`),
  KEY `Transaction_isFromGlobalCash_idx` (`isFromGlobalCash`),
  KEY `Transaction_isFeeTransfer_idx` (`isFeeTransfer`),
  KEY `Transaction_isMandorDisbursement_idx` (`isMandorDisbursement`),
  KEY `Transaction_isMandorExpense_idx` (`isMandorExpense`),
  KEY `Transaction_categoryId_fkey` (`categoryId`),
  KEY `Transaction_createdById_fkey` (`createdById`),
  CONSTRAINT `Transaction_cashSourceId_fkey` FOREIGN KEY (`cashSourceId`) REFERENCES `CashSource` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `Transaction_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `Transaction_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `Transaction_fundingStageId_fkey` FOREIGN KEY (`fundingStageId`) REFERENCES `FundingStage` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `Transaction_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Transaction`
--

LOCK TABLES `Transaction` WRITE;
/*!40000 ALTER TABLE `Transaction` DISABLE KEYS */;
/*!40000 ALTER TABLE `Transaction` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `User`
--

DROP TABLE IF EXISTS `User`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `User` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `passwordHash` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` enum('OWNER','ADMIN','MANDOR') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MANDOR',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `User_username_key` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `User`
--

LOCK TABLES `User` WRITE;
/*!40000 ALTER TABLE `User` DISABLE KEYS */;
INSERT INTO `User` VALUES ('cms7tq3p20000w9sq8c9klo5m','owner','Owner','$2b$10$e5AUGqfWTne35ivDmNAN6ex1dpcXJGgv3XhDi5eVHrPgLyjSOmE86','OWNER','2026-07-30 18:05:05.462','2026-07-30 18:43:47.391'),('cms7tq3uz0001w9sqfuj393zj','admin','Admin Pengawas','$2b$10$m6kdGv60UIezV5f1ykT2XeRm/Wza7fgYyAmSWnrs/zvLuxXT7Ohsa','ADMIN','2026-07-30 18:05:05.675','2026-07-30 18:43:47.364'),('cms7tq40p0002w9sqvph8n0o8','mandor','Mandor Lapangan','$2b$10$s2vl/0v6FtlTeortPdNAC.ER9OfsZbn8bl3a1s7kowRs9wbLZAVZW','MANDOR','2026-07-30 18:05:05.881','2026-07-30 18:43:47.084');
/*!40000 ALTER TABLE `User` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `WorkItem`
--

DROP TABLE IF EXISTS `WorkItem`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `WorkItem` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `date` datetime(3) NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `quantity` double DEFAULT NULL,
  `unit` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `amount` int NOT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  `projectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  KEY `WorkItem_projectId_idx` (`projectId`),
  KEY `WorkItem_date_idx` (`date`),
  CONSTRAINT `WorkItem_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `WorkItem`
--

LOCK TABLES `WorkItem` WRITE;
/*!40000 ALTER TABLE `WorkItem` DISABLE KEYS */;
/*!40000 ALTER TABLE `WorkItem` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `_prisma_migrations`
--

DROP TABLE IF EXISTS `_prisma_migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `_prisma_migrations` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `checksum` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `finished_at` datetime(3) DEFAULT NULL,
  `migration_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `logs` text COLLATE utf8mb4_unicode_ci,
  `rolled_back_at` datetime(3) DEFAULT NULL,
  `started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `applied_steps_count` int unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `_prisma_migrations`
--

LOCK TABLES `_prisma_migrations` WRITE;
/*!40000 ALTER TABLE `_prisma_migrations` DISABLE KEYS */;
INSERT INTO `_prisma_migrations` VALUES ('0d742a14-354b-4f25-b21a-1611d49d07f8','29c3f8283ed59a878c1bda348c129f2af7af455ffa259928e99ad640dd80b057','2026-07-30 18:04:20.725','20260730140000_init_mysql',NULL,NULL,'2026-07-30 18:04:10.137',1);
/*!40000 ALTER TABLE `_prisma_migrations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping routines for database 'kas_proyek'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-07-31  6:33:25
