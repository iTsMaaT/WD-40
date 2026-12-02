import { requestLifecycle } from "#utils/sharding/shardUtils.js";

export default {
    name: "shutdown",
    /**
     * Shuts the bot down (every shard when running under the shard manager).
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     */
    execute(client, logger) {
        console.log("Shutting down");
        requestLifecycle(client, "shutdown");
    },
};