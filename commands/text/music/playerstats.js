import { useStats } from "#root/utils/helpers/player/playerHelpers.js";
import { useQueue } from "discord-player";
import formatDuration from "#utils/functions/formatDuration.js";
import embedGenerator from "#utils/helpers/embedGenerator.js";

export default {
    name: "playerstats",
    description: "Get the stats of the current queue",
    category: "music",
    private: true,

    /**
     * @param {import("#utils/log.js")} logger The logger instance for logging errors and warnings
     * @param {import("discord.js").Client} client The Discord client instance
     * @param {import("discord.js").Message} message The message object that triggered the command
     * @param {string[]} args The command arguments
     * @param {Object} flags The command flags
     * @returns {Promise<void>}
     */
    async execute(logger, client, message, args, flags) {
        const queue = useQueue();
        if (!queue) return await message.reply({ embeds: [embedGenerator.error("There is no queue.")] });

        const stats = useStats(message.guild);
        if (!stats) return await message.reply({ embeds: [embedGenerator.error("There is no stats.")] });
        const embed = embedGenerator.info({
            title: "Queue stats",
            fields: [
                { 
                    name: "Status", 
                    value: 
                    `**Buffering:** ${stats.status.buffering ? "✅" : "❌"}\n` + 
                    `**Playing:** ${stats.status.playing ? "✅" : "❌"}\n` + 
                    `**Paused:** ${stats.status.paused ? "✅" : "❌"}\n` + 
                    `**Idle:** ${stats.status.idle ? "✅" : "❌"}`,
                },
                {
                    name: "Info",
                    value:
                    `**Tracks amount:** ${stats.tracksCount}\n` +
                    `**History size:** ${stats.historySize}\n` +
                    `**Extractors:** ${stats.extractors}\n` +
                    `**Listeners:** ${stats.listeners}\n`,
                },
                {
                    name: "Latencies",
                    value:
                    `**Event loop:** ${stats.latency.eventLoop == null ? "N/A" : formatDuration(stats.latency.eventLoop)}\n`,
                },
            ],
        });

        const remedia = stats.remedia;
        const na = (value, suffix = "") => value == null ? "N/A" : `${value}${suffix}`;
        embed.addFields({
            name: "Remedia",
            value: remedia
                ? `**Node:** ${remedia.id} (${remedia.type}, ${remedia.status})\n` +
                  `**Health:** transport ${na(remedia.transportHealth)}, processing ${na(remedia.processingHealth)}\n` +
                  `**Players:** ${na(remedia.playersActive)}/${na(remedia.playersMaximum)} (${na(remedia.playbackActive)} playing)\n` +
                  `**Voice connections:** ${na(remedia.connectionsActive)}/${na(remedia.connectionsMaximum)}\n` +
                  `**Guilds on node:** ${remedia.guilds}\n` +
                  `**CPU:** ${na(remedia.cpuPercent == null ? null : remedia.cpuPercent.toFixed(1), "%")} • **Threads:** ${na(remedia.threads)} • **Handles:** ${na(remedia.openHandles)}\n` +
                  `**Memory (process):** ${remedia.memoryBytes == null ? "N/A" : `${(remedia.memoryBytes / 1024 / 1024).toFixed(1)} MB`}` +
                  (remedia.lastError ? `\n**Last error:** ${remedia.lastError.slice(0, 200)}` : "")
                : "No Remedia node available",
        });

        await message.reply({ embeds: [embed] });
    },
};