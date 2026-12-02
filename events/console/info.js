import changelog from "#root/changelogs.json" with { type: "json" };
import formatDuration from "#utils/functions/formatDuration.js";
import { fetchGlobalStats, averagePing, totalShardCount } from "#utils/sharding/shardUtils.js";

export default {
    name: "info",
    /**
     * Prints the bot version, connection, uptime, guild, and member statistics (across every shard).
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     */
    async execute(client, logger) {
        const uptime = formatDuration(client.uptime, false, true);
        const WDVersion = changelog.slice(-1).map(({ version }) => { return version; }).join();
        const stats = await fetchGlobalStats(client);
        console.logger([
            "Bot Information:",
            `- Version: ${WDVersion}`,
            `- Shards: ${totalShardCount(client)}${stats.complete ? "" : " (some shards are not ready, partial stats)"}`,
            `- Ping: ${averagePing(stats.pings)}ms (average)`,
            ...stats.pings.map(p => `  - Shard ${p.ids.join(", ")}: ${p.ping}ms`),
            `- Uptime: ${uptime}`,
            `- Server Count: ${stats.guilds}`,
            `- User Count: ${stats.users}`,
        ].join("\n"));
    },
};
