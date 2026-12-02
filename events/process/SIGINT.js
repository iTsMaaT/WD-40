import DB from "../../utils/db/databaseManager.js";
export default {
    name: "SIGINT",
    /**
     * Closes the database and exits after receiving SIGINT.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {*} err The signal event argument.
     */
    async execute(client, logger, err) {
        // Under the manager, Ctrl+C reaches every process: let the manager stop the shards
        // (otherwise it could respawn a shard that exited before it got the signal)
        if (client.shard) return;
        DB.close();
        process.exit(1);
    },
};