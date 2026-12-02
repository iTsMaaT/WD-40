import { count, like } from "drizzle-orm";
import DB from "#root/utils/db/databaseManager.js";
import { repositories } from "#root/utils/db/tableManager.js";
import logger from "#utils/log.js";

// Counting "Executing [" rows scans the whole Logs table (Value is an unindexed TEXT column),
// which takes a long time on a big table. The result is cached and refreshed in the background.
const REFRESH_INTERVAL = 10 * 60 * 1000;
// How long a caller waits for the very first count before getting `null` back.
const FIRST_LOAD_WAIT = 3000;

/** @type {{ count: number, loggedAtSnapshot: number, fetchedAt: number } | null} */
let cached = null;
/** @type {Promise<void> | null} */
let pending = null;

function refresh() {
    if (pending) return pending;
    const loggedAtSnapshot = logger.logCounts.command;
    const logs = repositories.logs.default;
    pending = DB.drizzle
        .select({ value: count() })
        .from(logs)
        .where(like(logs.value, "Executing [%"))
        .then(([row]) => {
            cached = { count: Number(row.value), loggedAtSnapshot, fetchedAt: Date.now() };
        })
        .catch((err) => logger.error(err))
        .finally(() => { pending = null; });
    return pending;
}

/**
 * Approximate amount of commands ever executed, read from the Logs table.
 * Returns the cached count plus the commands this process logged since it was taken,
 * and refreshes it in the background when it is older than REFRESH_INTERVAL.
 * @returns {Promise<number | null>} `null` when there is no database or the first count isn't ready yet.
 */
export async function getExecutedCommandCount() {
    if (!DB.dbExists()) return null;
    if (!cached || Date.now() - cached.fetchedAt > REFRESH_INTERVAL) {
        const refreshing = refresh();
        if (!cached) await Promise.race([refreshing, new Promise(r => setTimeout(r, FIRST_LOAD_WAIT))]);
    }
    if (!cached) return null;
    return cached.count + (logger.logCounts.command - cached.loggedAtSnapshot);
}
