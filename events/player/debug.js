import config from "#utils/config/configUtils.js";

// Credentials some extractors print in their debug messages (e.g. Deezer logs its session cookie on login)
const SECRET_PATTERN = /("?\b(?:cookies?|arl|sid|token|access_token|refresh_token|authorization|license_token)\b"?\s*[:=]\s*(?:(?:Bearer|Basic)\s+)?)("(?:[^"\\]|\\.)*"|[^\s;,}]+)/gi;

/**
 * Replaces credential values in a debug message, so they don't end up in log files, the database or Sentry.
 * @param {string} text
 * @returns {string}
 */
function redactSecrets(text) {
    return text.replace(SECRET_PATTERN, (match, key, value) => `${key}${value.startsWith("\"") ? "\"[redacted]\"" : "[redacted]"}`);
}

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
        const text = String(log);
        // Crossfade decisions are always logged (few lines per track change, useful to see why a fade didn't happen)
        if (config.get("discordPlayer").logPlayerEvents || text.includes(": crossfade "))
            logger.debug("Player event:", redactSecrets(text));
    },
};
