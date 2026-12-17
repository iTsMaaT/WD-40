CREATE TABLE IF NOT EXISTS `Counters` (
    `Name` TEXT NOT NULL PRIMARY KEY,
    `Value` INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO `Counters` (`Name`, `Value`)
SELECT 'executedCommands', COUNT(*) FROM `Logs` WHERE `Value` LIKE 'Executing [%';
