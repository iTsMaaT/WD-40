import { useQueue } from "discord-player";
import embedGenerator from "#utils/helpers/embedGenerator.js";

export default {
    name: "seek",
    description: "Seek to a specific time in the current track.",
    usage: {
        required: {
            "seconds": "time in seconds to seek to",
        },
    },
    category: "music",
    examples: ["60"],
    cooldown: 1000,
    inVoiceChannel: true,
    inSameVoiceChannel: true,
    private: true,

    /**
     * @param {import("#utils/log.js")} logger The logger instance for logging errors and warnings
     * @param {import("discord.js").Client} client The Discord client instance
     * @param {import("discord.js").Message} message The message object that triggered the command
     * @param {string[]} args The command arguments
     * @returns {Promise<void>}
     */
    async execute(logger, client, message, args) {
        const queue = useQueue();

        if (!queue || !queue.node.isPlaying()) 
            return await message.reply({ embeds: [embedGenerator.warning("No music is currently playing.")] });
        

        const seekTime = parseInt(args[0], 10);
        const durationSec = Math.floor(queue.currentTrack.durationMS / 1000);

        if (isNaN(seekTime) || seekTime < 0 || seekTime > durationSec) 
            return await message.reply({ embeds: [embedGenerator.warning(`Please provide a valid time in seconds (0-${durationSec}).`)] });
        

        const sentMessage = await message.reply({ embeds: [embedGenerator.info({ description: `Seeking to ${seekTime} seconds...` })] });

        try {
            await seekTrack(queue, seekTime * 1000);
            await sentMessage.edit({ embeds: [embedGenerator.success(`Seeked to ${seekTime} seconds in the current track.`)] });
        } catch (err) {
            logger?.error?.(err);
            await sentMessage.edit({ embeds: [embedGenerator.error("Failed to seek in the current track.")] });
        }
    },
};
/**
 * Seeks in the current track. Streams that can only be read once (Deezer, TTS, ...) can only seek forward,
 * so a refused backwards seek restarts the same track and seeks forward from its start instead.
 *
 * @param {import("discord-player").GuildQueue} queue
 * @param {number} positionMs
 * @returns {Promise<void>}
 */
async function seekTrack(queue, positionMs) {
    try {
        return await queue.node.seek(positionMs);
    } catch (error) {
        const currentMs = queue.node.getTimestamp()?.current?.value ?? 0;
        if (positionMs >= currentMs || !/backwards/i.test(error?.message ?? "")) throw error;
    }

    const track = queue.currentTrack;
    const started = waitForTrackStart(queue, track, 30000);
    queue.insertTrack(track, 0);
    await queue.node.skip();
    await started;
    if (positionMs > 0) await queue.node.seek(positionMs);
}

/**
 * @param {import("discord-player").GuildQueue} queue
 * @param {import("discord-player").Track} track
 * @param {number} timeoutMs
 * @returns {Promise<void>} Resolves when the track starts playing in the queue
 */
function waitForTrackStart(queue, track, timeoutMs) {
    const events = queue.player.events;
    return new Promise((resolve, reject) => {
        const onStart = (startedQueue, startedTrack) => {
            if (startedQueue !== queue || startedTrack?.id !== track.id) return;
            cleanup();
            resolve();
        };
        const timer = setTimeout(() => {
            cleanup();
            reject(new Error("The track didn't restart in time."));
        }, timeoutMs);
        const cleanup = () => {
            clearTimeout(timer);
            events.off("playerStart", onStart);
        };
        events.on("playerStart", onStart);
    });
}
