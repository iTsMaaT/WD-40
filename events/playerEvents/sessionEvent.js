// Logs the Remedia playback lifecycle (a few lines per track), to diagnose transitions and crossfades
const LOGGED_EVENTS = new Set(["playbackStarted", "playbackCompleted", "playbackFailed", "prepareRequested"]);

export default {
    name: "sessionEvent",
    once: false,
    /**
     * Logs native Remedia session events related to track transitions.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {*} queue The queue owning the session.
     * @param {string} name The native event name.
     * @param {*} event The raw native event.
     */
    execute(client, logger, queue, name, event) {
        if (!LOGGED_EVENTS.has(name)) return;
        const snapshot = queue.node?.session?.snapshot;
        const details = {
            generation: event?.generation,
            state: event?.state,
            durationMs: event?.info?.durationMs ?? snapshot?.source?.durationMs,
            remainingMs: event?.remainingMs,
            crossfade: snapshot?.crossfade ? `${snapshot.crossfade.enabled ? "on" : "off"} ${snapshot.crossfade.durationMs}ms` : "none",
            transition: event?.transition?.type,
            error: event?.error?.message,
        };
        const text = Object.entries(details).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}=${value}`).join(" ");
        logger.debug(`[Session] ${queue.guild?.name ?? queue.id}: ${name} ${text}`);
    },
};
