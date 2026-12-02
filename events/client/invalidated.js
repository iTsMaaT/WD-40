import { Events } from "discord.js";
import { sendToChannel, shardLabel } from "#utils/sharding/shardUtils.js";

export default {
    name: Events.Invalidated,
    once: false,
    log: true,
    /**
     * Reports an invalidated client session and exits so the bot can restart.
     * @param {import("discord.js").Client} client The invalidated Discord client.
     * @param {object} logger The application logger.
     */
    async execute(client, logger) {
        // Exiting only restarts this shard: the manager respawns it
        logger.severe(`[${shardLabel(client)}] The client was invalidated, restarting...`);
        await sendToChannel(client, process.env.STATUS_CHANNEL_ID, `Restarting ${shardLabel(client)} : Invalidated.`);
        setTimeout(function() {
            process.exit(1);
        }, 1000 * 3);   
    },
};