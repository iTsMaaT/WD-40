import embedGenerator from "#utils/helpers/embedGenerator.js";
import { useQueue, useMainPlayer, QueueRepeatMode } from "discord-player";

export default {
    name: "skip",
    description: "Skip a currently playing song",
    category: "music",
    aliases: ["next"],
    cooldown: 1000,
    inVoiceChannel: true,
    inSameVoiceChannel: true,

    /**
     * @param {import("#utils/log.js")} logger The logger instance for logging errors and warnings
     * @param {import("discord.js").Client} client The Discord client instance
     * @param {import("discord.js").Message} message The message object that triggered the command
     * @param {string[]} args The command arguments
     * @param {Object} flags The command flags
     * @returns {Promise<void>}
     */
    async execute(logger, client, message, args, flags) {
        let queue = useQueue();
        if (!queue || !queue.currentTrack) return await message.reply({ embeds: [embedGenerator.error("There is nothing in the queue right now.")] });

        try {
            // skip() resolves once the next track has started, so currentTrack is already the new one afterwards
            const skippedTrack = queue.currentTrack;
            await queue.node.skip();

            await message.reply({ embeds: [embedGenerator.info({
                title: "Skipped",
                thumbnail: { url: skippedTrack.thumbnail },
                description: skippedTrack.url ? `[${skippedTrack.title}](${skippedTrack.url})` : skippedTrack.title,
            }).withAuthor(message.author)] });

            queue = useQueue();
            if (!queue || !queue.currentTrack) {
                if (queue?.repeatMode !== QueueRepeatMode.AUTOPLAY) return await message.channel.send({ embeds: [embedGenerator.error("There is nothing left to play.")] });
                else return await message.channel.send({ embeds: [embedGenerator.warning("Autoplay is enabled, a song will start playing shortly.")] });
            } 

            await message.channel.send({ embeds: [embedGenerator.info({
                title: "Now playing",
                thumbnail: { url: queue.currentTrack.thumbnail },
                description: queue.currentTrack.url ? `[${queue.currentTrack.title}](${queue.currentTrack.url})` : queue.currentTrack.title,
            })] });
        } catch (e) {
            logger.error(e);
            return await message.reply({ embeds: [embedGenerator.error("An error occurred.")] });
        }
    },
}; 