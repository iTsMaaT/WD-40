import { Player, QueryType } from "discord-player";
import { lrclibPlugin } from "@discord-player/plugin-host";
import { YoutubeExtractor } from "discord-player-youtubei";
import { DeezerExtractor, NodeDecryptor } from "discord-player-deezer";
import { SoundgasmExtractor } from "discord-player-soundgasm";
import { TTSExtractor } from "discord-player-tts";
import { SoundcloudExtractor } from "discord-player-soundcloud";
import { SpotifyExtractor } from "discord-player-spotify";
import { AppleMusicExtractor } from "discord-player-applemusic";
import { SubsonicExtractor } from "discord-player-subsonic";
import { directMediaPlugin } from "#utils/helpers/player/directMediaPlugin.js";
import { startInterceptor } from "#utils/helpers/player/interceptor.js";
import { buildBridgeQuery, pickBestMatch } from "#utils/helpers/player/bridgeMatcher.js";
import { traceStream } from "#utils/helpers/player/streamTrace.js";
import { bufferStream } from "#utils/helpers/player/bufferStream.js";
import { withCheckedSabr } from "#utils/helpers/player/youtubeSabrStream.js";
import { Readable } from "node:stream";
import youtubeCookieHandler from "#utils/helpers/youtubeCookieHandler/youtubeCookieHandler.js";
import config from "#utils/config/configUtils.js";
import logger from "#utils/log.js";

import { Log } from "youtubei.js";
import { Logger as GoogleVideoLogger, LogLevel as GoogleVideoLogLevel } from "googlevideo/utils";
Log.setLevel(Log.Level.NONE);

// googlevideo (YouTube SABR streams) prints to the console and hides warnings by default, so a stream
// aborting only showed its last error, not the stalls and failed requests before it. Sent to the debug log
// with discordPlayer.logPlayerEvents on (read on every message so ">config reload" can toggle it).
const googleVideoLogger = GoogleVideoLogger.getInstance();
googleVideoLogger.log = (level, tag, ...messages) => {
    // Errors and warnings only, its debug level logs every request
    if (level > GoogleVideoLogLevel.WARN || !config.get("discordPlayer")?.logPlayerEvents) return;
    const text = messages.map((message) => message instanceof Error ? message.message : String(message)).join(" ");
    logger.debug(`[googlevideo] ${GoogleVideoLogLevel[level]} [${tag}] ${text.slice(0, 500)}`);
};

const discordPlayerConfig = config.get("discordPlayer");
const extractors = discordPlayerConfig?.extractors || {};
const bridgeMatching = discordPlayerConfig?.bridgeMatching || {};

/**
 * Creates the discord-player v8 Player. Audio is handled by an embedded Remedia engine in this process
 * (it bundles FFmpeg and libopus, and speaks Discord voice itself), so the Player only needs a way to send
 * voice gateway payloads and every raw gateway packet the client receives.
 *
 * @param {import("discord.js").Client} client
 * @returns {Promise<Player>}
 */
async function initPlayer(client) {
    const player = new Player({
        send(guildId, payload) {
            const guild = client.guilds.cache.get(guildId);
            // Must throw when the payload can't be routed, so the Player can fail the connection attempt
            if (!guild) throw new Error(`Guild ${guildId} is not cached on this shard.`);
            return guild.shard.send(payload);
        },
        // Needed for leaveOnEmpty / pauseOnEmpty: the human (non-bot) users in a voice channel, null if unknown
        async resolveVoiceChannelUsers(guildId, channelId) {
            const channel = client.channels.cache.get(channelId);
            if (!channel?.isVoiceBased()) return null;
            return channel.members.filter((member) => !member.user.bot).map((member) => member.id);
        },
        plugins: [
            lrclibPlugin(),
            ...(extractors.Attachment?.enabled ? [directMediaPlugin()] : []),
        ],
        crossfade: getCrossfadeOptions(discordPlayerConfig?.crossfade),
        // One embedded (in-process) Remedia node per shard; capacity = max simultaneous voice sessions it accepts
        nodes: [{ id: "local", type: "embedded", capacity: discordPlayerConfig?.maxVoiceSessionsPerShard || 64 }],
    });

    // Every raw packet, READY included, so the Player can follow voice states and servers
    client.on("raw", (packet) => player.receive(packet));
    client.once("clientReady", (readyClient) => {
        player.initialize(readyClient.user.id).catch((error) => logger.error("Failed to initialize the player:", error));
    });

    if (discordPlayerConfig?.downloadStreams) startInterceptor(player);

    return player;
}

/**
 * Wraps a v7 extractor class for the v8 compatibility adapter:
 * - v8 reads the priority when the extractor is registered, so it has to be set in the constructor
 *   (changing `priority` after register() does nothing anymore).
 * - v8 stops at the first extractor that throws while matching or bridging, and only falls back to
 *   bridging when stream() returns nothing (a throw fails the track). v7 caught those errors and moved on,
 *   so they are turned into "no result" here to keep the v7 fallback behaviour.
 * - With discordPlayer.logPlayerEvents on, the streams it returns are traced (see streamTrace.js), to see
 *   when and how a source stream ends.
 * - With matchBridges, bridge() checks what it found instead of streaming the first search result
 *   (see bridgeMatcher.js), and passes the track on to the next extractor when nothing matches well enough.
 * - The streams it returns only count once they give data, so one that fails right away is bridged instead of
 *   failing the track. With prefetchBytes, they are also read ahead of the player (see bufferStream.js).
 *
 * @template {typeof import("discord-player").BaseExtractor} T
 * @param {T} Extractor
 * @param {number | undefined} priority
 * @param {{ matchBridges?: boolean, prefetchBytes?: number }} [options]
 * @returns {T}
 */
function legacyExtractor(Extractor, priority, { matchBridges = false, prefetchBytes = 0 } = {}) {
    const name = Extractor.name.replace(/^_+|Extractor$/g, "");

    return class extends Extractor {
        constructor(...args) {
            super(...args);
            if (typeof priority === "number") this.priority = priority;
        }

        async validate(...args) {
            try {
                return await super.validate(...args);
            } catch (error) {
                this.debug(`validate() failed, skipping: ${error?.message ?? error}`);
                return false;
            }
        }

        async stream(track) {
            try {
                let result = (await super.stream(track)) ?? undefined;
                if (!(result instanceof Readable)) return result;
                // Read on every call so ">config reload" can turn it on without a restart. Traced before
                // prefetching, so the trace shows when the source itself ended, not when the player got there
                if (config.get("discordPlayer")?.logPlayerEvents) result = traceStream(result, `${name} "${track.title}" (${track.duration})`);
                const buffered = await bufferStream(result, prefetchBytes);
                if (!buffered) this.debug("stream() gave no data, falling back to bridging");
                return buffered ?? undefined;
            } catch (error) {
                this.debug(`stream() failed, falling back to bridging: ${error?.message ?? error}`);
                return undefined;
            }
        }

        async bridge(track, sourceExtractor, ...rest) {
            try {
                // A track from this same extractor isn't a bridge (it retries its own source), leave that as is
                if (matchBridges && sourceExtractor?.identifier !== this.identifier) return await this.matchedBridge(track);
                return (await super.bridge(track, sourceExtractor, ...rest)) ?? null;
            } catch (error) {
                this.debug(`bridge() failed, trying the next extractor: ${error?.message ?? error}`);
                return null;
            }
        }

        /**
         * Searches this source for the track, streams the best match, or returns null when no result is close enough.
         * @param {import("discord-player").Track} track
         */
        async matchedBridge(track) {
            const query = buildBridgeQuery(track);
            const result = await this.handle(query, { type: QueryType.AUTO_SEARCH, requestedBy: track.requestedBy });
            const candidates = (result?.tracks ?? []).slice(0, bridgeMatching.candidates ?? 5);
            const best = pickBestMatch(track, candidates);
            const minScore = bridgeMatching.minScore ?? 0.6;

            if (!best || best.score < minScore) {
                logger.debug(`[Bridge] ${name}: no match for "${track.title}" (searched "${query}", ${candidates.length} results${best ? `, best "${best.track.title}" scored ${best.score.toFixed(2)}: ${best.reason}` : ""})`);
                return null;
            }

            const stream = await this.stream(best.track);
            if (!stream) return null;
            logger.debug(`[Bridge] ${name}: "${track.title}" -> "${best.track.title}" (score ${best.score.toFixed(2)}: ${best.reason})`);
            track.bridgedTrack = best.track;
            track.bridgedExtractor = this;
            return stream;
        }
    };
}

/**
 * Whether bridges to this extractor are checked: it must be able to stream and to be bridged to.
 * @param {object} [entry] The extractor's config.discordPlayer.extractors entry
 * @returns {boolean}
 */
function shouldMatchBridges(entry) {
    return bridgeMatching.enabled !== false && !!entry?.canStream && !!entry?.canBridge;
}

/**
 * Registers a v7 extractor through the v8 compatibility adapter
 *
 * @param {Player} player
 * @param {typeof import("discord-player").BaseExtractor} Extractor
 * @param {object} options
 * @param {number | undefined} priority
 * @param {{ matchBridges?: boolean, prefetchBytes?: number }} [wrapperOptions] See legacyExtractor()
 */
async function registerLegacy(player, Extractor, options, priority, wrapperOptions = {}) {
    try {
        return await player.extractors.register(legacyExtractor(Extractor, priority, wrapperOptions), options ?? {});
    } catch (error) {
        logger.error(`Failed to register ${Extractor.identifier}:`, error);
        return null;
    }
}

/**
 * Registers all extractors
 *
 * @param {Player} player
 * @returns
 */
async function registerExtractors(player) {
    if (extractors.Subsonic.enabled) {
        await registerLegacy(player, SubsonicExtractor, {
            username: process.env.SUBSONIC_USERNAME,
            password: process.env.SUBSONIC_PASSWORD,
            host: process.env.SUBSONIC_URL,
        }, extractors.Subsonic.priority);
    }

    if (extractors.Soundgasm.enabled) {
        logger.info("Loading SoundgasmExtractor extractor...");
        await registerLegacy(player, SoundgasmExtractor, extractors.Soundgasm.config, extractors.Soundgasm.priority);
    }

    if (extractors.Soundcloud.enabled) {
        logger.info("Loading Soundcloud extractor...");
        await registerLegacy(player, SoundcloudExtractor, extractors.Soundcloud.config, extractors.Soundcloud.priority, { matchBridges: shouldMatchBridges(extractors.Soundcloud) });
    }

    if (extractors.Youtubei.enabled || extractors.Youtubei.config.attemptYoutubeSearchEvenIfDisabled.useScraping) {
        logger.info("Loading YoutubeiExtractor extractor...");
        // One below the configured priority, as before (see the Soundcloud priority comment in config.jsonc)
        const priority = extractors.Youtubei.priority ? extractors.Youtubei.priority - 1 : undefined;
        // Its SABR streams stop after a minute when YouTube refuses their PO token, instead of falling back, see youtubeSabrStream.js
        const streamOrder = extractors.Youtubei.config?.streamOrder ?? [];
        await registerLegacy(player, withCheckedSabr(YoutubeExtractor, streamOrder), getYoutubeExtractorOptions(extractors.Youtubei.config), priority, {
            matchBridges: shouldMatchBridges(extractors.Youtubei),
            // Downloaded ahead of playback, see bufferStream.js
            prefetchBytes: (extractors.Youtubei.prefetchMB ?? 64) * 1024 * 1024,
        });
    }

    if (extractors.Deezer.enabled) {
        logger.info("Loading Deezer extractor...");
        await registerLegacy(player, DeezerExtractor, getDeezerExtractorOptions(extractors.Deezer.config), extractors.Deezer.priority, { matchBridges: shouldMatchBridges(extractors.Deezer) });
    }

    if (extractors.Spotify.enabled) {
        logger.info("Loading SpotifyExtractor extractor...");
        await registerLegacy(player, SpotifyExtractor, getSpotifyExtractorOptions(extractors.Spotify.config), extractors.Spotify.priority);
    }

    if (extractors.AppleMusic.enabled) {
        logger.info("Loading AppleMusicExtractor extractor...");
        await registerLegacy(player, AppleMusicExtractor, extractors.AppleMusic.config, extractors.AppleMusic.priority);
    }

    if (extractors.TTS.enabled) {
        logger.info("Loading TTSExtractor extractor...");
        await registerLegacy(player, TTSExtractor, extractors.TTS.config, extractors.TTS.priority);
    }
}

/**
 * Reloads all extractors
 * 
 * @param {Player} player 
 * @returns
 */
async function reload(player) {
    await player.extractors.unregisterAll();
    await registerExtractors(player);
}

/**
 * Builds the Player's crossfade option from config.discordPlayer.crossfade.
 * Values left out (or null) use the Remedia node defaults (5000 ms overlap, 30000 ms preparation, equalPower).
 *
 * @param {object} [crossfadeConfig]
 * @returns {import("discord-player").CrossfadeOptions}
 */
function getCrossfadeOptions(crossfadeConfig) {
    if (!crossfadeConfig?.enabled) return false;

    const options = { enabled: true };
    if (typeof crossfadeConfig.durationMs === "number") options.durationMs = crossfadeConfig.durationMs;
    if (typeof crossfadeConfig.prepareBeforeMs === "number") options.prepareBeforeMs = crossfadeConfig.prepareBeforeMs;
    if (crossfadeConfig.curve) options.curve = crossfadeConfig.curve;
    return options;
}

/**
 * Gets the Youtube extractor options
 *
 * @param {object} playerconfig 
 * @returns 
 */
function getYoutubeExtractorOptions(playerconfig) {
    /** @type {import("discord-player-youtubei").YoutubeOptions} */
    const options = { downloads: {} };

    if (Array.isArray(playerconfig?.streamOrder) && playerconfig.streamOrder.length)
        options.downloads.trialOrder = playerconfig.streamOrder;

    if (playerconfig?.useCookie) {
        const { cookiePath, cookieHeader } = youtubeCookieHandler.getYoutubeCookies();
        if (cookieHeader) options.cookie = cookieHeader;
        if (cookiePath) options.downloads.ytdlp = { cookiePath };
    }

    return options;
}

/**
 * Gets the Deezer extractor options
 * 
 * @param {object} playerconfig 
 * @returns 
 */
function getDeezerExtractorOptions(playerconfig) {
    const options = {
        decryptor: NodeDecryptor,
        reloadUserInterval: playerconfig?.reloadUserInterval || 32400000,
    };

    if (playerconfig?.useAccount) {
        options.arl = process.env.DEEZER_ARL_COOKIE;
        options.decryptionKey = process.env.DEEZER_MASTER_KEY;
    }

    return options;
}

/**
 * Gets the Spotify extractor options
 * 
 * @param {object} playerconfig 
 * @returns 
 */
function getSpotifyExtractorOptions(playerconfig) {
    const options = {};

    if (playerconfig?.useAccount) {
        options.clientId = process.env.SPOTIFY_CLIENT_ID;
        options.clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    }

    options.anon = {
        maxPagingQueries: playerconfig?.maxPagingQueries ?? 100,
    };

    return options;
}

function tokenToObject(token) {
    if (!token.includes("; ") || !token.includes("=")) {
        throw new Error(
            "Error: this is not a valid authentication token. Make sure you are putting the entire string instead of just what's behind access_token=",
        );
    }

    const kvPair = token.split("; ");

    const validKeys = [
        "access_token",
        "expiry_date",
        "expires_in",
        "refresh_token",
        "scope",
        "token_type",
        "client",
    ];
    const finalObject = {};
    for (const kv of kvPair) {
        const [key, value] = kv.split("=");
        if (!validKeys.includes(key)) continue;
        finalObject[key] = Number.isNaN(Number(value))
            ? value
            : Number(value);
    }

    // perform final checks
    const requiredKeys = ["access_token", "expiry_date", "refresh_token"];

    for (const key of requiredKeys) {
        if (!(key in finalObject)) {
            throw new Error(
                `Error: Invalid authentication keys. Missing the required key ${key}. Make sure you are putting the entire string instead of just what's behind access_token=`,
            );
        }
    }

    return finalObject;
}

export { initPlayer, registerExtractors, reload };