import { PassThrough, pipeline } from "node:stream";

const FIRST_DATA_TIMEOUT_MS = 30_000;

/**
 * Puts a buffer between an extractor's stream and the player, and waits for the stream's first data.
 *
 * - Some streams fail only once they are read: discord-player-youtubei returns yt-dlp's output before
 *   yt-dlp has even started (and when it can't, an empty stream). The player then fails the track instead of
 *   bridging it, which it only does when stream() returns nothing. So a stream that errors, ends or stays
 *   silent before its first data gives null here, for stream() to return nothing.
 * - With `maxBytes`, the stream is read ahead of the player, up to that much kept in memory. The player only
 *   reads what it needs to play in real time, so a YouTube SABR stream stays open (and can fail) for the whole
 *   song, and a track prepared for a crossfade sits half downloaded until it starts. Reading ahead downloads
 *   the whole track in a few seconds instead.
 *
 * Destroying the returned stream destroys the source too, and a later source error reaches the player as before.
 *
 * @param {import("node:stream").Readable} source The extractor's stream
 * @param {number} [maxBytes] How much may be read ahead (0: only the usual small buffer)
 * @returns {Promise<import("node:stream").Readable | null>} The stream to hand to the player, null when it gave no data
 */
function bufferStream(source, maxBytes = 0) {
    const buffer = new PassThrough(maxBytes > 0 ? { readableHighWaterMark: maxBytes } : {});
    // Nobody listens to the buffer until it is handed over, and an error before that would crash the bot
    const ignoreError = () => null;
    buffer.on("error", ignoreError);

    return new Promise((resolve) => {
        let settled = false;
        const settle = (stream) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            source.off("data", onData);
            if (stream) buffer.off("error", ignoreError);
            else buffer.destroy();
            resolve(stream);
        };
        const onData = (chunk) => {
            if (chunk?.length) settle(buffer);
        };
        const timer = setTimeout(() => settle(null), FIRST_DATA_TIMEOUT_MS);

        // Ended or failed before any data. Afterwards, an error reaches the player through the buffer
        pipeline(source, buffer, () => settle(null));
        source.on("data", onData);
    });
}

export { bufferStream };
