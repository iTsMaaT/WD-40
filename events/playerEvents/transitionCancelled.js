export default {
    name: "transitionCancelled",
    once: false,
    /**
     * Logs that a planned crossfade was cancelled.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {*} queue The queue.
     * @param {*} track The track that was going to fade in.
     * @param {*} event The raw Remedia event.
     */
    execute(client, logger, queue, track, event) {
        logger.debug(`[Crossfade] ${queue.guild?.name ?? queue.id}: crossfade to "${track?.title ?? "unknown track"}" cancelled${event?.reason ? ` (${event.reason})` : ""}`);
    },
};
