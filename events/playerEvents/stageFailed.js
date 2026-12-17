export default {
    name: "stageFailed",
    once: false,
    /**
     * Logs that the next track couldn't be prepared, so it will start without a crossfade.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {*} queue The queue.
     * @param {*} track The track that failed to stage, null when discord-player couldn't tell which one it was.
     * @param {Error} error Why staging failed.
     */
    execute(client, logger, queue, track, error) {
        // The staged track is the next one, unless the queue changed since
        const next = queue.tracks?.at(0);
        const name = track ? `"${track.title}"` : next ? `"${next.title}" (probably)` : "the next track";
        logger.warning(`[Crossfade] ${queue.guild?.name ?? queue.id}: preparing ${name} failed, it will start without a crossfade: ${error?.message ?? error}`);
    },
};
