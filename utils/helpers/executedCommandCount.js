import { eq } from "drizzle-orm";
import DB from "#root/utils/db/databaseManager.js";
import { repositories } from "#root/utils/db/tableManager.js";
import logger from "#utils/log.js";

/**
 * Amount of commands ever executed.
 * Read from the Counters table, which logger.command() increments and whose migration seeded it
 * from the Logs table, so this is a single primary key lookup instead of a scan of the Logs table.
 * @returns {Promise<number | null>} `null` when there is no database or the counter can't be read.
 */
export async function getExecutedCommandCount() {
    if (!DB.dbExists()) return null;
    const counters = repositories.counters.default;
    try {
        const [row] = await DB.drizzle
            .select({ value: counters.value })
            .from(counters)
            .where(eq(counters.name, "executedCommands"));
        return row ? Number(row.value) : null;
    } catch (err) {
        logger.error(err);
        return null;
    }
}
