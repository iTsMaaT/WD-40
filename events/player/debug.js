import config from "#utils/config/configUtils.js";

export default {
    name: "debug",
    once: false,
    /**
     * Logs a discord-player debug message when player-event logging is enabled.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {string} log The player debug message.
     */
    execute(client, logger, log) {
        // Crossfade decisions are always logged (few lines per track change, useful to see why a fade didn't happen)
        if (config.get("discordPlayer").logPlayerEvents || String(log).includes(": crossfade "))
            logger.debug("Player event:", log);
    },
};