export default {
    name: "stageFailed",
    once: false,
    /**
     * Logs that the next track couldn't be prepared, so it will start without a crossfade.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {*} queue The queue.
     * @param {*} track The track that failed to stage.
     * @param {Error} error Why staging failed.
     */
    execute(client, logger, queue, track, error) {
        logger.warning(`[Crossfade] ${queue.guild?.name ?? queue.id}: preparing "${track?.title ?? "unknown track"}" failed, it will start without a crossfade: ${error?.message ?? error}`);
    },
};
