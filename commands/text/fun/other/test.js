import os from "node:os";
import dns from "node:dns/promises";
import { useMainPlayer } from "discord-player";
import { Innertube } from "youtubei.js";
import { createSabrStream } from "simple-ytdl-core";
import { Logger } from "googlevideo/utils";
import { createSabrStream as createCheckedSabrStream } from "#utils/helpers/player/youtubeSabrStream.js";

const DEFAULT_VIDEO = "0VI7DQx6VgM";
const TIMEOUT_MS = 30_000;

/**
 * Streams a video over SABR and reports whether YouTube asked for attestation. Stops at the end of the
 * video, at the first "pending", or after 30 seconds.
 * @param {() => Promise<import("node:stream").Readable>} createStream
 */
async function probeSabr(createStream) {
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
        const stream = await createStream();
        end = await new Promise((resolve) => {
            const timer = setTimeout(() => resolve("timed out"), TIMEOUT_MS);
            const finish = (reason) => { clearTimeout(timer); resolve(reason); };
            stream.on("data", (chunk) => {
                bytes += chunk.length;
                if (pending) finish("attestation pending");
            });
            stream.on("end", () => finish("complete"));
            stream.on("error", (error) => finish(`error: ${error.message}`));
        });
        stream.destroy();
    } catch (error) {
        end = `failed to start: ${error.message}`;
    } finally {
        logger.log = log;
    }
    return `${end}, ${Math.round(bytes / 1024)} KB in ${((Date.now() - start) / 1000).toFixed(1)}s, pending: ${pending}, stalls: ${stalls}`;
}

/**
 * A fetch that only connects over IPv4 (its own connection pool, so connections already open over IPv6
 * aren't reused). Null when undici (a discord.js dependency) can't be loaded.
 */
async function createIpv4Fetch() {
    try {
        const { Agent } = await import("undici");
        const dispatcher = new Agent({ connect: { family: 4 } });
        return (input, init) => fetch(input, { ...init, dispatcher });
    } catch {
        return null;
    }
}

/**
 * Whether this machine has public IPv6, and how YouTube resolves
 */
async function describeNetwork() {
    const addresses = Object.values(os.networkInterfaces()).flat().filter((entry) => !entry.internal);
    // Not link-local, private or Teredo (Windows' tunnel, 2001:0::/32)
    const publicIpv6 = addresses.filter((entry) => entry.family === "IPv6" && !/^(fe80|fc|fd|2001:0:)/i.test(entry.address));
    const youtube = await dns.lookup("www.youtube.com", { all: true }).catch(() => []);
    const families = [...new Set(youtube.map((entry) => `IPv${entry.family}`))].join(" + ") || "lookup failed";
    return `public IPv6 on this machine: ${publicIpv6.length ? `yes (${publicIpv6.length})` : "no"}, www.youtube.com resolves to: ${families}, DNS order: ${dns.getDefaultResultOrder?.() ?? "?"}`;
}

export default {
    name: "test",
    description: "Test command",
    category: "fun",
    private: true,

    /**
     * Checks whether YouTube accepts this machine's SABR streams (">test [video id]"): with a fresh session
     * without cookies and with the YouTube extractor's own session, then both again over IPv4 only.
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
        const reply = await message.reply("Testing SABR streams, this takes up to two minutes...");

        const extractor = [...useMainPlayer().extractors.store.values()].find((entry) => /youtubei/.test(entry.identifier));
        const cookie = extractor?.options?.cookie;
        const lines = [
            `node ${process.version} ${os.platform()} ${os.release()}, video ${videoId}`,
            await describeNetwork(),
            "",
            "default network:",
        ];

        lines.push(`  fresh session, no cookies: ${await probeSabr(async () => createSabrStream(await Innertube.create(), videoId))}`);
        lines.push(extractor?.innertube
            ? `  extractor session (logged in: ${extractor.innertube.session.logged_in}): ${await probeSabr(() => createSabrStream(extractor.innertube, videoId))}`
            : "  extractor session: YouTube extractor not loaded");

        // Every request of the stream over IPv4, except BotGuard's (it runs in its own worker thread)
        const ipv4Fetch = await createIpv4Fetch();
        lines.push("IPv4 only:");
        if (!ipv4Fetch) {
            lines.push("  couldn't load undici to force IPv4");
        } else {
            const probeIpv4 = (options) => probeSabr(async () =>
                createCheckedSabrStream(await Innertube.create({ ...options, fetch: ipv4Fetch }), videoId, { fetch: ipv4Fetch }));
            lines.push(`  fresh session, no cookies: ${await probeIpv4({})}`);
            lines.push(cookie ? `  with the extractor's cookies: ${await probeIpv4({ cookie })}` : "  with the extractor's cookies: no cookies configured");
        }

        logger.info(`[Test] ${lines.filter(Boolean).join(" / ")}`);
        await reply.edit("```\n" + lines.join("\n") + "\n```");
    },
};
