CREATE TABLE IF NOT EXISTS `Counters` (
    `Name` VARCHAR(64) NOT NULL,
    `Value` BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (`Name`)
) ENGINE = InnoDB COLLATE = utf8mb4_unicode_ci;

INSERT IGNORE INTO `Counters` (`Name`, `Value`)
SELECT 'executedCommands', COUNT(*) FROM `Logs` WHERE `Value` LIKE 'Executing [%';
