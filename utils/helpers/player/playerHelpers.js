import { useQueue } from "discord-player";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { toggleLiveChat } from "./playerLiveChat.js";
import { distubePluginToExtractor } from "./distubePluginToDiscordPlayerExtractor.js";
import { DIRECT_MEDIA_PLUGIN_ID } from "./directMediaPlugin.js";
import { authorNames } from "./bridgeMatcher.js";
import { YoutubeExtractor } from "discord-player-youtubei";
import { DeezerExtractor } from "discord-player-deezer";
import { SoundgasmExtractor } from "discord-player-soundgasm";
import { TTSExtractor } from "discord-player-tts";
import { SoundcloudExtractor } from "discord-player-soundcloud";
import { SpotifyExtractor } from "discord-player-spotify";
import { AppleMusicExtractor } from "discord-player-applemusic";

const identifierMap = {
    "youtubei": YoutubeExtractor.identifier,
    "deezer": DeezerExtractor.identifier,
    "soundcloud": SoundcloudExtractor.identifier,
    "spotify": SpotifyExtractor.identifier,
    "applemusic": AppleMusicExtractor.identifier,
    "tts": TTSExtractor.identifier,
    "attachment": DIRECT_MEDIA_PLUGIN_ID,
    "Soundgasm": SoundgasmExtractor.identifier,
};

// discord-player v8 dropped player.eventLoopLag, so the event loop delay is measured here
const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
eventLoopDelay.enable();

/**
 * Average event loop delay since the last call, in ms
 * @returns {number}
 */
const getEventLoopLag = () => {
    const mean = eventLoopDelay.mean / 1e6;
    eventLoopDelay.reset();
    return Number.isFinite(mean) ? mean : 0;
};

/**
 * Get the loop mode of the queue.
 * 
 * @param {Queue} queue - The queue to get the loop mode from.
 * @returns {string} The loop mode of the queue.
 */
const getLoopMode = (queue) => {
    const modes = ["❌ Off", "✅ Track", "✅ Queue", "✅ Autoplay"];
    return modes[queue?.repeatMode] || "❌ Off";
};

/**
 * Get the pause mode of the queue.
 * 
 * @param {Queue} queue - The queue to get the pause mode from.
 * @returns {string} The pause mode of the queue.
 */
const getPauseMode = (queue) => queue?.node?.isPaused() ? "✅ Paused" : "❌ Unpaused";

/**
 * Get the formatted source string of the queue.
 * 
 * @param {Queue} queue - The queue to get the source from.
 * @returns {string} The source of the queue.
 */
const getFormattedSource = (queue) => {
    const sourceMap = {
        youtube: "YouTube",
        soundcloud: "SoundCloud",
        deezer: "Deezer",
        spotify: "Spotify",
        applemusic: "Apple Music",
        tidal: "Tidal",
    };
    return sourceMap[queue?.source] || "N/A";
};

/**
 * Get the stats of the queue.
 * 
 * @param {Queue} queue - The queue to get the stats from.
 * @returns {object} The stats of the queue.
 */
const useStats = (guild) => {
    const queue = useQueue(guild);
    if (!queue) return null;
    // v8 dropped queue.stats.generate(), so the same shape is rebuilt from the queue state
    const channelId = queue.node.session?.channelId;
    const channel = channelId ? guild.channels?.cache.get(channelId) : null;
    return {
        status: {
            buffering: queue.isBuffering(),
            playing: queue.node.isPlaying(),
            paused: queue.node.isPaused(),
            idle: queue.node.isIdle(),
        },
        tracksCount: queue.size,
        historySize: queue.history.size,
        extractors: queue.player.extractors.size,
        listeners: channel?.members ? channel.members.filter((member) => !member.user.bot).size : "N/A",
        latency: { eventLoop: getEventLoopLag() },
        counters: queue.stats,
        remedia: getRemediaStats(queue),
    };
};

/**
 * Stats of the Remedia node playing a queue (the embedded engine, so CPU and memory are the bot process's)
 *
 * @param {import("discord-player").GuildQueue} queue
 * @returns {object | null}
 */
const getRemediaStats = (queue) => {
    const snapshots = queue.player.nodeSnapshots ?? [];
    const nodeId = queue.node.getSession(false)?.nodeId;
    const node = snapshots.find((snapshot) => snapshot.nodeId === nodeId || snapshot.id === nodeId) ?? snapshots[0];
    if (!node) return null;
    const stats = node.statistics;
    return {
        id: node.id,
        type: node.type,
        status: node.status,
        lastError: node.lastError,
        guilds: node.assignedGuilds.length,
        playersActive: stats?.playersActive ?? null,
        playersMaximum: stats?.playersMaximum ?? null,
        playbackActive: stats?.playbackActive ?? null,
        connectionsActive: stats?.connectionsActive ?? null,
        connectionsMaximum: stats?.connectionsMaximum ?? null,
        transportHealth: stats?.transportHealth ?? null,
        processingHealth: stats?.processingHealth ?? null,
        cpuPercent: stats?.cpu?.processPercent ?? null,
        threads: stats?.cpu?.threadCount ?? null,
        memoryBytes: stats?.memory?.residentBytes ?? null,
        openHandles: stats?.resources?.openHandles ?? null,
    };
};

/**
 * Search for a valid extractor based on the stream priorities.
 * 
 * @param {PlayerConfig} playerConfig - The player configuration.
 * @returns {Extractor} The extractor to use.
 */
const searchWithPriorities = function(playerConfig) {
    const extractorsArray = Object.entries(playerConfig.extractors);

    const streamableAndBridgeableExtractors = extractorsArray.filter(extractor => {
        return extractor[1].canStream && extractor[1].canBridge && extractor[1].enabled;
    }).sort((a, b) => {
        return  b[1].priority - a[1].priority;
    });

    return identifierMap[streamableAndBridgeableExtractors[0][0].toLowerCase()] || null; 
};

/**
 * Get the probable bridge source based on the player configuration.
 * 
 * @param {PlayerConfig} playerConfig - The player configuration.
 * @param {boolean} providesStream - Whether the source provides a stream.
 * @returns {string} The probable bridge source.
 */
const getProbableBridgeSource = function(playerConfig, providesStream) {
    if (providesStream) return "Itself";
    const extractorsArray = Object.entries(playerConfig.extractors);
    const streamableAndBridgeableExtractors = extractorsArray.filter(extractor => {
        return extractor[1].canStream && extractor[1].canBridge && extractor[1].enabled;
    }).sort((a, b) => {
        return  b[1].priority - a[1].priority;
    });

    const streamProviders = streamableAndBridgeableExtractors.map(extractor => extractor[0]);

    return streamProviders.length > 0 ? streamProviders.join(" \\▶ ") : "N/A";
};

/**
 * Builds discord-player v8 queue options (used for player.play()'s nodeOptions) from the flat v7-style
 * config.discordPlayer.globalPlayerNodeOptions. v8 nests them (playback, lifecycle, connectionOptions).
 *
 * @param {object} metadata The queue metadata (channel, guild, requestedBy, ...)
 * @param {object} [nodeOptions] config.discordPlayer.globalPlayerNodeOptions
 * @returns {import("discord-player").GuildQueueOptions}
 */
const buildQueueOptions = function(metadata, nodeOptions = {}) {
    return {
        metadata,
        maxSize: nodeOptions.maxSize,
        playback: {
            volume: nodeOptions.volume,
        },
        history: {
            maxHistorySize: nodeOptions.maxHistorySize,
        },
        lifecycle: {
            pauseOnEmpty: nodeOptions.pauseOnEmpty,
            leaveOnEnd: nodeOptions.leaveOnEnd,
            leaveOnEndCooldown: nodeOptions.leaveOnEndCooldown,
            leaveOnStop: nodeOptions.leaveOnStop,
            leaveOnStopCooldown: nodeOptions.leaveOnStopCooldown,
            leaveOnEmpty: nodeOptions.leaveOnEmpty,
            leaveOnEmptyCooldown: nodeOptions.leaveOnEmptyCooldown,
        },
        connectionOptions: {
            selfDeaf: true,
            connectTimeoutMs: nodeOptions.connectTimeoutMs,
            // Re-creates the stream at the new position for sources that can't seek natively (v7 behaviour)
            enableFallbackSeeking: !nodeOptions.disableSeeker,
        },
    };
};

/**
 * Queues tracks in a voice channel and starts playback if nothing is playing.
 * Replaces player.play(): in v8 it (and queue.play() given a SearchResult) only queues the first track,
 * while queue.play() given an array queues all of them.
 *
 * @param {import("discord-player").Player} player
 * @param {import("discord.js").VoiceBasedChannel} channel The voice channel to play in
 * @param {import("discord-player").Track | import("discord-player").Track[]} tracks
 * @param {import("discord-player").GuildQueueOptions} queueOptions Only used when the queue is created (see buildQueueOptions)
 * @returns {Promise<{ queue: import("discord-player").GuildQueue, track: import("discord-player").Track }>}
 */
const playTracks = async function(player, channel, tracks, queueOptions) {
    const list = Array.isArray(tracks) ? tracks : [tracks];
    const queue = await player.createQueue(channel.guild.id, queueOptions);
    const result = await queue.play(list, {
        connectionOptions: { ...queueOptions?.connectionOptions, channelId: channel.id },
    });
    return { queue, track: result.track ?? list[0] };
};

/**
 * Gets the id of whatever provided a track: the v7 extractor's identifier, or the v8 source plugin's id
 * (v8 plugin tracks, like direct links and local files, have no extractor).
 *
 * @param {import("discord-player").Track} track
 * @returns {string} The source id, "N/A" if unknown
 */
const getTrackSourceId = function(track) {
    return track?.extractor?.identifier || track?.sourceReference?.pluginId || "N/A";
};

/**
 * A track's artists as text. discord-player v8 stores them as a list of { name }, which prints as
 * "[object Object]" when used directly in a string.
 *
 * @param {import("discord-player").Track} track
 * @param {string} [fallback] Returned when the track has no artist (embed field values can't be empty)
 * @returns {string} The artist names separated by ", "
 */
const formatTrackAuthors = function(track, fallback = "Unknown") {
    return authorNames(track).join(", ") || fallback;
};

export {
    getTrackSourceId,
    formatTrackAuthors,
    getEventLoopLag,
    buildQueueOptions,
    playTracks,
    getLoopMode,
    getPauseMode,
    getFormattedSource,
    toggleLiveChat,
    useStats,
    searchWithPriorities,
    getProbableBridgeSource,
    distubePluginToExtractor,
};