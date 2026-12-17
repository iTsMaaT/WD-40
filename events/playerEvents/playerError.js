import embedGenerator from "#utils/helpers/embedGenerator.js";

export default {
    name: "playerError",
    once: false,
    /**
     * Notifies the queue's text channel of a playback error, skips the failed track and starts the next one.
     *
     * discord-player v8 doesn't skip a failed track (v7 did): it puts it back at the front of the queue and
     * stops, so without this the queue stays silent until someone skips manually.
     *
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {import("discord-player").GuildQueue} queue The queue where playback failed.
     * @param {Error} error The playback error.
     * @param {import("discord-player").Track} [track] The track that failed.
     */
    async execute(client, logger, queue, error, track) {
        const failedTrack = track ?? queue.currentTrack;
        const skipped = await skipFailedTrack(queue, failedTrack, logger);

        const embed = embedGenerator.error({
            title: "Player error",
        }).withAuthor(queue.metadata.requestedBy);

        if (failedTrack) {
            embed.data.description = skipped
                ? "An error occured, the following track was skipped."
                : "An error occured while playing the following track.";
            embed.data.fields = [{
                name: "**Track title:**",
                value: `[${failedTrack.title}](${failedTrack.url})`,
            }];
        } else {
            embed.data.description = "An error occured, a track might've been skipped";
        }

        try {
            await queue.metadata.channel.send({ embeds: [embed] });
        } catch (err) {
            //
        }
        logger.info(`Queue: ${queue.metadata.guild.name} threw error on track ${failedTrack?.title || "N/A"}${skipped ? " (skipped)" : ""}: \n ${error}`);
    },
};

/**
 * Removes a failed track that the player put back at the front of the queue, then plays the next track.
 * Does nothing when something is still playing (e.g. the outgoing track of a crossfade failed while the
 * incoming one plays), so only a queue that actually stopped is advanced.
 *
 * @param {import("discord-player").GuildQueue} queue
 * @param {import("discord-player").Track | null | undefined} track
 * @param {object} logger
 * @returns {Promise<boolean>} Whether the track was removed from the queue
 */
async function skipFailedTrack(queue, track, logger) {
    try {
        // playerError is emitted before the failed track is put back in the queue, let that happen first
        await new Promise((resolve) => setImmediate(resolve));
        if (!track || queue.deleted) return false;
        if (queue.node.isPlaying() || queue.node.isPaused() || queue.node.isBuffering()) return false;
        if (queue.tracks.at(0)?.id !== track.id) return false;

        queue.node.remove(track);
        if (!queue.tracks.size) return true;

        await queue.node.play();
        return true;
    } catch (err) {
        logger.error(`Queue: ${queue.metadata?.guild?.name ?? queue.guild?.id} failed to skip the failed track:`, err);
        return false;
    }
}
