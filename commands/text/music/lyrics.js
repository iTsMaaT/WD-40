import { useQueue, useMainPlayer } from "discord-player";
import embedGenerator from "#utils/helpers/embedGenerator.js";
import { formatTrackAuthors } from "#root/utils/helpers/player/playerHelpers.js";

export default {
    name: "lyrics",
    description: "Gives lyrics for the currently playing song",
    category: "music",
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
        const queue = useQueue();
        const player = useMainPlayer();

        if (!queue || !queue.tracks || !queue.currentTrack) return await message.reply({ embeds: [embedGenerator.error("There is nothing in the queue / currently playing.")] });

        // v8 searches the lyrics providers (LRCLIB) with the track itself and returns { plain, synced, metadata }
        const results = await player.lyrics.search(queue.currentTrack, { guildId: message.guild.id }).catch(() => []);
        const lyrics = results.find(result => result.plain.available);
        const plainLyrics = lyrics?.plain.text;

        if (!plainLyrics) return await message.reply({ embeds: [embedGenerator.error("Couldn't find lyrics.")] });

        const trimmedLyrics = plainLyrics.substring(0, 1997);

        const embed = embedGenerator.info({
            title: lyrics.metadata?.trackName ?? lyrics.metadata?.name ?? queue.currentTrack.title,
            description: trimmedLyrics.length === 1997 ? `${trimmedLyrics}...` : trimmedLyrics,
        }).setAuthor({
            name: lyrics.metadata?.artistName ?? formatTrackAuthors(queue.currentTrack),
        });

        await message.reply({ embeds: [embed] });
    },
};