import os from "node:os";
import { useMainPlayer } from "discord-player";
import { Innertube } from "youtubei.js";
import { createSabrStream } from "simple-ytdl-core";
import { Logger } from "googlevideo/utils";

const DEFAULT_VIDEO = "0VI7DQx6VgM";
const TIMEOUT_MS = 30_000;

/**
 * Streams a video over SABR (simple-ytdl-core, as the YouTube extractor does) and reports whether YouTube
 * asked for attestation. Stops at the end of the video, at the first "pending", or after 30 seconds.
 * @param {import("youtubei.js").Innertube} innertube
 * @param {string} videoId
 */
async function probeSabr(innertube, videoId) {
    const logger = Logger.getInstance();
    const log = logger.log;
    let pending = 0;
    let stalls = 0;
    // googlevideo logs through this singleton, so other streams playing right now are counted too
    logger.log = function(level, tag, ...messages) {
        const text = messages.map(String).join(" ");
        if (/attestation (pending|rejected)/.test(text)) pending++;
        if (/stalled/.test(text)) stalls++;
        return log.call(this, level, tag, ...messages);
    };

    const start = Date.now();
    let bytes = 0;
    let end;
    try {
        const stream = await createSabrStream(innertube, videoId);
        const done = new Promise((resolve) => {
            const timer = setTimeout(() => resolve("timed out"), TIMEOUT_MS);
            const finish = (reason) => { clearTimeout(timer); resolve(reason); };
            stream.on("data", (chunk) => {
                bytes += chunk.length;
                if (pending) finish("attestation pending");
            });
            stream.on("end", () => finish("complete"));
            stream.on("error", (error) => finish(`error: ${error.message}`));
        });
        end = await done;
        stream.destroy();
    } catch (error) {
        end = `failed to start: ${error.message}`;
    } finally {
        logger.log = log;
    }
    return `${end}, ${Math.round(bytes / 1024)} KB in ${((Date.now() - start) / 1000).toFixed(1)}s, pending: ${pending}, stalls: ${stalls}`;
}

export default {
    name: "test",
    description: "Test command",
    category: "fun",
    private: true,

    /**
     * Checks whether YouTube accepts this machine's SABR streams (">test [video id]"), with a fresh session
     * without cookies and with the YouTube extractor's own session.
     *
     * @param {import("#utils/log.js")} logger The logger instance for logging errors and warnings
     * @param {import("discord.js").Client} client The Discord client instance
     * @param {import("discord.js").Message} message The message object that triggered the command
     * @param {string[]} args The command arguments
     * @param {Object} flags The command flags
     * @returns {Promise<void>}
     */
    async execute(logger, client, message, args, flags) {
        const videoId = args[0] ?? DEFAULT_VIDEO;
        const reply = await message.reply("Testing SABR streams, this takes up to a minute...");

        const extractor = [...useMainPlayer().extractors.store.values()].find((entry) => /youtubei/.test(entry.identifier));
        const lines = [`node ${process.version} ${os.platform()} ${os.release()}, video ${videoId}`];
        lines.push(`fresh session, no cookies: ${await probeSabr(await Innertube.create(), videoId)}`);
        lines.push(extractor?.innertube
            ? `extractor session (logged in: ${extractor.innertube.session.logged_in}): ${await probeSabr(extractor.innertube, videoId)}`
            : "extractor session: YouTube extractor not loaded");

        logger.info(`[Test] ${lines.join(" / ")}`);
        await reply.edit("```\n" + lines.join("\n") + "\n```");
    },
};
