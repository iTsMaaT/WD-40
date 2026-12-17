import { PassThrough, pipeline } from "node:stream";

/**
 * Reads a source stream ahead of the player, up to `maxBytes` kept in memory.
 *
 * The player only reads what it needs to play in real time, so a YouTube SABR stream stays open (and can
 * fail) for the whole song, and a track prepared for a crossfade sits half downloaded until it starts.
 * Reading ahead downloads the whole track in a few seconds instead.
 *
 * Destroying the returned stream destroys the source too, and a source error reaches the player as before.
 *
 * @param {import("node:stream").Readable} source The extractor's stream
 * @param {number} maxBytes How much may be buffered before the source is paused (backpressure as usual)
 * @returns {import("node:stream").Readable} The stream to hand to the player instead of the source
 */
function prefetchStream(source, maxBytes) {
    const buffer = new PassThrough({ readableHighWaterMark: maxBytes });
    pipeline(source, buffer, () => null);
    return buffer;
}

export { prefetchStream };
