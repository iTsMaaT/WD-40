import { Transform, pipeline } from "node:stream";
import logger from "#utils/log.js";

// Marks streams that are already traced, e.g. a Deezer stream that Spotify's extractor returns as its own
const TRACED = Symbol("tracedStream");

/**
 * Passes a source stream through a byte counter and logs how it ended: naturally, with an error, or closed
 * by the player. Used to tell whether a track that stops early was cut by its source (e.g. YouTube ending
 * the stream after 30 seconds) or by the player.
 *
 * Destroying the returned stream destroys the source too, and a source error reaches the player as before.
 *
 * @param {import("node:stream").Readable} source The extractor's stream
 * @param {string} label Who the stream is for, e.g. `Youtube "Song" (3:33)`
 * @returns {import("node:stream").Readable} The stream to hand to the player instead of the source
 */
function traceStream(source, label) {
    if (source[TRACED]) return source;
    const openedAt = Date.now();
    let bytes = 0;
    let firstByteAt = null;
    // Closing a source makes some of them error (SABR: "The operation was aborted"), so whoever closed first
    // decides how the end is reported
    let sourceFailed = false;
    let closedByPlayer = false;
    source.on("error", () => { sourceFailed = true; });

    const counter = new Transform({
        transform(chunk, encoding, callback) {
            if (firstByteAt === null) {
                firstByteAt = Date.now();
                logger.debug(`[Stream] ${label}: first data after ${((firstByteAt - openedAt) / 1000).toFixed(1)}s`);
            }
            bytes += chunk.length;
            callback(null, chunk);
        },
        destroy(error, callback) {
            if (!sourceFailed && !this.writableFinished) closedByPlayer = true;
            callback(error);
        },
    });
    counter[TRACED] = true;

    const summary = () => `after ${((Date.now() - openedAt) / 1000).toFixed(1)}s, ${(bytes / 1024).toFixed(0)} KB received`;

    logger.debug(`[Stream] ${label}: opened`);
    pipeline(source, counter, (error) => {
        if (closedByPlayer) logger.debug(`[Stream] ${label}: closed by the player ${summary()}`);
        else if (!error) logger.debug(`[Stream] ${label}: source ended ${summary()}`);
        else logger.debug(`[Stream] ${label}: source failed ${summary()}: ${error.message}`);
    });

    return counter;
}

export { traceStream };
