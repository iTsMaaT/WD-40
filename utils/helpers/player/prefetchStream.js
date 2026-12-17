import { PassThrough, pipeline } from "node:stream";

/**
 * Reads a source stream ahead of the player, up to `maxBytes` kept in memory.
 *
 * YouTube SABR streams (googlevideo) count the time they spend without downloading anything, and abort after
 * three 30 second "stalls" ("Stream stalled 3 times. Aborting"), with a request timeout of 30 seconds too.
 * The player only reads what it needs to play in real time, and a track prepared for a crossfade isn't read
 * at all until the crossfade starts, so googlevideo's own 3 MB buffer fills up, the download waits, and the
 * waiting counts as stalling. Reading ahead lets the download finish at its own pace instead.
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
