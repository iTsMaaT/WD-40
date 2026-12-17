import { PassThrough, pipeline } from "node:stream";

const FIRST_DATA_TIMEOUT_MS = 30_000;

/**
 * Waits for an extractor's stream to give its first data before it is handed to the player.
 *
 * Some streams fail only once they are read: discord-player-youtubei returns yt-dlp's output before yt-dlp
 * has even started (and when it can't, an empty stream). The player then fails the track instead of bridging
 * it, which it only does when stream() returns nothing. So a stream that errors, ends or stays silent before
 * its first data gives null here, for stream() to return nothing.
 *
 * Destroying the returned stream destroys the source too, and a later source error reaches the player as before.
 *
 * @param {import("node:stream").Readable} source The extractor's stream
 * @returns {Promise<import("node:stream").Readable | null>} The stream to hand to the player, null when it gave no data
 */
function awaitFirstData(source) {
    const stream = new PassThrough();
    // Nobody listens to the stream until it is handed over, and an error before that would crash the bot
    const ignoreError = () => null;
    stream.on("error", ignoreError);

    return new Promise((resolve) => {
        let settled = false;
        const settle = (result) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            source.off("data", onData);
            if (result) stream.off("error", ignoreError);
            else stream.destroy();
            resolve(result);
        };
        const onData = (chunk) => {
            if (chunk?.length) settle(stream);
        };
        const timer = setTimeout(() => settle(null), FIRST_DATA_TIMEOUT_MS);

        // Ended or failed before any data. Afterwards, an error reaches the player through the stream
        pipeline(source, stream, () => settle(null));
        source.on("data", onData);
    });
}

export { awaitFirstData };
