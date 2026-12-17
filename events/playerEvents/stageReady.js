export default {
    name: "stageReady",
    once: false,
    /**
     * Logs that the next track is loaded and ready to crossfade.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {*} queue The queue.
     * @param {*} track The staged track.
     */
    execute(client, logger, queue, track) {
        logger.debug(`[Crossfade] ${queue.guild?.name ?? queue.id}: "${track?.title ?? "unknown track"}" ready to fade in`);
    },
};
