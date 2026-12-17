export default {
    name: "willPrepareNextTrack",
    once: false,
    /**
     * Logs that the next track is being prepared for a crossfade.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {*} queue The queue preparing its next track.
     * @param {*} track The track being prepared.
     * @param {*} event The raw Remedia event (remainingMs, transitionInMs).
     */
    execute(client, logger, queue, track, event) {
        logger.debug(`[Crossfade] ${queue.guild?.name ?? queue.id}: preparing "${track?.title}" (${event?.remainingMs ?? "?"} ms left, fade in ${event?.transitionInMs ?? "?"} ms)`);
    },
};
