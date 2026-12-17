import { getEventLoopLag } from "#root/utils/helpers/player/playerHelpers.js";
import embedGenerator from "#utils/helpers/embedGenerator.js";
import { getLoopMode, getPauseMode, getTrackSourceId, formatTrackAuthors } from "#root/utils/helpers/player/playerHelpers.js";
import { useQueue, useTimeline, useMainPlayer } from "discord-player";
import isURL from "#utils/functions/isURL.js";

export default {
    name: "nowplaying",
    description: "See what song is currently playing",
    category: "music",
    aliases: ["np", "playing"],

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
        const timeline = useTimeline();

        if (!queue || !queue.currentTrack) return await message.reply({ embeds: [embedGenerator.error("There is nothing in the queue right now.")] });

        const track = queue.currentTrack;

        const embed = embedGenerator.info({
            title: "Now Playing",
            description: 
                `${isURL(track.url) ? `[${track.title}](${track.url})` : track.title}\n` +
                `Requested by: ${track.requestedBy?.displayName || "N/A"}`,
            thumbnail: { url: track.thumbnail },
            fields: [
                { name: "Author", value: formatTrackAuthors(track) },
                { name: "Progress", value: (track.live || track.raw?.live) ? "Live ┃ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬🔘 ┃ Infinity (99%)" : `${queue.node.createProgressBar()} (${timeline.timestamp?.progress}%)` }, 
                { name: "Loop mode", value: getLoopMode(queue), inline: true },
                { name: "Play mode", value: getPauseMode(queue), inline: true },
                { name: "Extractor", value: `\`${getTrackSourceId(track)}\`` },
            ],
            footer: { text: `Event Loop Lag: ${getEventLoopLag().toFixed(0)}ms` },
        }).withAuthor(track.requestedBy || message.author);

        await message.reply({ embeds: [embed] });
    },
};