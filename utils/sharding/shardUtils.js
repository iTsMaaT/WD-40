import { ShardClientUtil } from "discord.js";
import config from "#utils/config/configUtils.js";

/**
 * Message types exchanged over IPC between the shard manager (index.js) and the shard processes (bot.js).
 * Prefixed so they never collide with discord.js' own internal sharding messages.
 */
export const IPC = {
    /** Manager -> shard: run a console command. `{ input }` */
    CONSOLE: "wd40:console",
    /** Shard -> manager: restart every shard (and the manager). */
    RESTART: "wd40:restart",
    /** Shard -> manager: shut everything down. */
    SHUTDOWN: "wd40:shutdown",
    /** Shard -> manager: prompt the local AI (loaded in the manager only). `{ id, question, systemPrompt, history, options }` */
    AI_REQUEST: "wd40:ai:request",
    /** Manager -> shard: answer to an AI_REQUEST. `{ id, response }` or `{ id, error }` */
    AI_RESPONSE: "wd40:ai:response",
};

/**
 * Whether the client runs under the ShardingManager (as opposed to a standalone `node bot.js`).
 * @param {import("discord.js").Client} client
 * @returns {boolean}
 */
export function isSharded(client) {
    return Boolean(client.shard);
}

/**
 * The primary shard (the one holding shard 0) runs the work that must only happen once
 * for the whole bot: deploying commands, status messages, live stats, activity rotation...
 * A standalone process is always primary.
 * @param {import("discord.js").Client} client
 * @returns {boolean}
 */
export function isPrimaryShard(client) {
    return !client.shard || client.shard.ids.includes(0);
}

/**
 * Human-readable label of the shard(s) this process handles, e.g. "Shard 0" or "Shards 0, 1".
 * @param {import("discord.js").Client} client
 * @returns {string}
 */
export function shardLabel(client) {
    const ids = client.shard?.ids ?? [0];
    return `Shard${ids.length > 1 ? "s" : ""} ${ids.join(", ")}`;
}

/**
 * Total amount of shards the bot runs with.
 * @param {import("discord.js").Client} client
 * @returns {number}
 */
export function totalShardCount(client) {
    return client.shard?.count ?? client.options.shardCount ?? 1;
}

/**
 * Whether a guild belongs to one of the shards this process handles.
 * Used before touching data of guilds the process can't see (other shards' guilds).
 * @param {import("discord.js").Client} client
 * @param {string} guildId
 * @returns {boolean}
 */
export function ownsGuild(client, guildId) {
    if (!client.shard) return true;
    return client.shard.ids.includes(ShardClientUtil.shardIdForGuildId(guildId, client.shard.count));
}

/**
 * Runs a function on every shard and returns the results (one per process).
 * Standalone, it simply runs the function locally.
 * If some shards are not spawned yet (during startup) it falls back to the local result.
 * @template T
 * @param {import("discord.js").Client} client
 * @param {(client: import("discord.js").Client, context: any) => T} fn Serialized and evaluated in each shard: it can't use imports or closures.
 * @param {any} [context] Serializable data passed as the second argument.
 * @returns {Promise<{ results: T[], complete: boolean }>} `complete` is false when only the local result could be gathered.
 */
export async function broadcastEval(client, fn, context) {
    if (!client.shard) return { results: [await fn(client, context)], complete: true };
    try {
        return { results: await client.shard.broadcastEval(fn, { context }), complete: true };
    } catch {
        return { results: [await fn(client, context)], complete: false };
    }
}

/**
 * Aggregated statistics across every shard.
 * @param {import("discord.js").Client} client
 * @returns {Promise<{ guilds: number, users: number, channels: number, voiceConnections: number, queues: number, tracks: number, listeners: number, pings: { ids: number[], ping: number }[], complete: boolean }>}
 */
export async function fetchGlobalStats(client) {
    const { results, complete } = await broadcastEval(client, (c) => {
        let queues = 0;
        let tracks = 0;
        let listeners = 0;
        let voiceConnections = 0;
        // discord-player v8: no generateStatistics(), and voice goes through Remedia instead of discord.js voice adapters
        for (const queue of c.player?.nodes?.cache?.values() ?? []) {
            queues++;
            tracks += queue.size + (queue.node.isPlaying() ? 1 : 0);
            const session = queue.node.getSession(false);
            if (!session) continue;
            voiceConnections++;
            const channel = c.channels.cache.get(session.channelId);
            listeners += channel?.members ? channel.members.filter((member) => !member.user.bot).size : 0;
        }
        return {
            ids: c.shard?.ids ?? [0],
            guilds: c.guilds.cache.size,
            users: c.guilds.cache.reduce((acc, guild) => acc + guild.memberCount, 0),
            channels: c.channels.cache.size,
            voiceConnections,
            ping: c.ws.ping,
            queues,
            tracks,
            listeners,
        };
    });

    const sum = (key) => results.reduce((acc, r) => acc + r[key], 0);
    return {
        guilds: sum("guilds"),
        users: sum("users"),
        channels: sum("channels"),
        voiceConnections: sum("voiceConnections"),
        queues: sum("queues"),
        tracks: sum("tracks"),
        listeners: sum("listeners"),
        pings: results.map(r => ({ ids: r.ids, ping: r.ping })),
        complete,
    };
}

/**
 * Average websocket ping across every shard.
 * @param {{ ping: number }[]} pings
 * @returns {number}
 */
export function averagePing(pings) {
    const valid = pings.filter(p => p.ping >= 0);
    if (!valid.length) return -1;
    return Math.round(valid.reduce((acc, p) => acc + p.ping, 0) / valid.length);
}

/**
 * Resolves a channel by ID from any shard: from the cache when the channel's guild
 * belongs to this shard, otherwise from the API (sending, fetching messages... work through REST).
 * @param {import("discord.js").Client} client
 * @param {string} channelId
 * @returns {Promise<import("discord.js").Channel | null>}
 */
export async function resolveChannel(client, channelId) {
    if (!channelId) return null;
    const cached = client.channels.cache.get(channelId);
    if (cached) return cached;
    try {
        return await client.channels.fetch(channelId, { allowUnknownGuild: true, cache: false });
    } catch {
        return null;
    }
}

/**
 * Sends a message to a channel that may live on another shard.
 * @param {import("discord.js").Client} client
 * @param {string} channelId
 * @param {string | import("discord.js").MessageCreateOptions} payload
 * @returns {Promise<import("discord.js").Message | null>}
 */
export async function sendToChannel(client, channelId, payload) {
    const channel = await resolveChannel(client, channelId);
    if (!channel?.isSendable?.()) return null;
    return channel.send(payload).catch(() => null);
}

/**
 * Applies an in-memory config operation on every shard, so toggles like debug/superuser
 * don't only affect the shard that received the command.
 * @param {import("discord.js").Client} client
 * @param {"set" | "reset" | "resetAll" | "delete" | "reload"} operation
 * @param {string} [key]
 * @param {any} [value] Must be serializable.
 * @returns {Promise<void>}
 */
export async function syncConfig(client, operation, key, value) {
    // Falls back to the local shard only while other shards are still spawning
    await broadcastEval(client, (c, ctx) => c.applyConfigOperation(ctx.operation, ctx.key, ctx.value), { operation, key, value });
}

/**
 * Local implementation of a config operation (exposed on the client as `client.applyConfigOperation`).
 * @param {"set" | "reset" | "resetAll" | "delete" | "reload"} operation
 * @param {string} [key]
 * @param {any} [value]
 * @returns {boolean}
 */
export function applyConfigOperation(operation, key, value) {
    switch (operation) {
        case "set": config.set(key, value); break;
        case "reset": config.reset(key); break;
        case "resetAll": config.resetAll(); break;
        case "delete": if (config.has(key)) config.delete(key); break;
        case "reload": config.reload(); break;
        default: throw new Error(`Unknown config operation: ${operation}`);
    }
    return true;
}

/**
 * Asks the shard manager to restart or shut down the whole bot.
 * Standalone, it exits the process (code 1 = restart for the process supervisor, 0 = shutdown).
 * @param {import("discord.js").Client} client
 * @param {"restart" | "shutdown"} action
 * @returns {Promise<void>}
 */
export async function requestLifecycle(client, action) {
    if (client.shard) {
        await client.shard.send({ type: action === "restart" ? IPC.RESTART : IPC.SHUTDOWN });
        return;
    }
    process.exit(action === "restart" ? 1 : 0);
}
